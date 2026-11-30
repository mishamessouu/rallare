// Runs the real Worker and RoomObject in local workerd (through wrangler) and
// talks to them over HTTP and real WebSocket Connections, the way a client does.

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unstable_startWorker } from 'wrangler';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ServerMessage } from '../src/protocol.js';

type Worker = Awaited<ReturnType<typeof unstable_startWorker>>;
type Message<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

const CONFIG = join(import.meta.dirname, '..', 'wrangler.jsonc');
/** Per-message wait. Generous for slow CI machines; it costs time only when a test fails. */
const WAIT_MS = 10_000;
// A test must outlast one message wait, so a missing message fails with its own clear error.
vi.setConfig({ testTimeout: 3 * WAIT_MS });

let stateDir: string;
let worker: Worker;
let base: URL;

async function startWorker(): Promise<void> {
  worker = await unstable_startWorker({
    config: CONFIG,
    dev: { persist: stateDir, server: { hostname: '127.0.0.1', port: 0 }, inspector: false, logLevel: 'error' },
  });
  base = await worker.url;
}

beforeAll(async () => {
  stateDir = await mkdtemp(join(tmpdir(), 'rallare-worker-test-'));
  await startWorker();
}, 30_000);

afterAll(async () => {
  await worker?.dispose();
  await rm(stateDir, { recursive: true, force: true });
});

const http = (path: string, init: { method?: string } = {}) => worker.fetch(new URL(path, base).href, init);

async function newRoom(): Promise<string> {
  const response = await http('/rooms', { method: 'POST' });
  expect(response.status).toBe(201);
  const { code } = (await response.json()) as { code: string };
  return code;
}

/** One client Connection. `next` waits for the next message of a type and skips the ones before it. */
class Client {
  readonly received: ServerMessage[] = [];
  private read = 0;
  private wake: (() => void) | null = null;
  private closed = false;
  /** Resolves when this Connection has closed. */
  readonly gone: Promise<void>;

  private constructor(readonly ws: WebSocket) {
    this.gone = new Promise((resolve) => ws.addEventListener('close', () => resolve(), { once: true }));
    ws.addEventListener('message', (event) => {
      this.received.push(JSON.parse(String(event.data)) as ServerMessage);
      this.wake?.();
    });
    ws.addEventListener('close', () => {
      this.closed = true;
      this.wake?.();
    });
    ws.addEventListener('error', () => {});
  }

  static async open(code: string): Promise<Client> {
    const url = new URL(`/rooms/${code}/connection`, base);
    url.protocol = 'ws:';
    const ws = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      ws.addEventListener('open', () => resolve(), { once: true });
      ws.addEventListener('error', () => reject(new Error(`Could not open a Connection to ${code}.`)), { once: true });
    });
    return new Client(ws);
  }

  /** Opens a Connection and says hello; resolves with the welcome. */
  static async join(code: string, name: string, token?: string): Promise<[Client, Message<'welcome'>]> {
    const client = await Client.open(code);
    client.send(token === undefined ? { type: 'hello', name } : { type: 'hello', name, token });
    return [client, await client.next('welcome')];
  }

  send(message: unknown): void {
    this.ws.send(JSON.stringify(message));
  }

  async next<T extends ServerMessage['type']>(type: T, wanted: (m: Message<T>) => boolean = () => true): Promise<Message<T>> {
    const deadline = Date.now() + WAIT_MS;
    for (;;) {
      while (this.read < this.received.length) {
        const message = this.received[this.read++] as ServerMessage;
        if (message.type === type && wanted(message as Message<T>)) return message as Message<T>;
      }
      if (this.closed) throw new Error(`Connection closed while waiting for ${type}.`);
      const left = deadline - Date.now();
      if (left <= 0) throw new Error(`No ${type} within ${WAIT_MS} ms. Got: ${JSON.stringify(this.received.map((m) => m.type))}`);
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, left);
        this.wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      this.wake = null;
    }
  }

  close(): void {
    this.ws.close();
  }
}

describe('HTTP routes', () => {
  it('POST /rooms makes a Room whose code works in GET /rooms/{code}', async () => {
    // The code's format is checked in room-code.test.ts; here it only has to round-trip.
    const code = await newRoom();
    const response = await http(`/rooms/${code}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ code, status: 'waiting' });
  });

  it('accepts a room code in lower case', async () => {
    const code = await newRoom();
    const response = await http(`/rooms/${code.toLowerCase()}`);
    expect(await response.json()).toEqual({ code, status: 'waiting' });
    const client = await Client.open(code.toLowerCase());
    client.close();
  });

  it.each(['/rooms/ABCDE', '/rooms/ABCDE/connection'])('answers 404 for %s, a room that does not exist', async (path) => {
    const response = await http(path);
    expect(response.status).toBe(404);
  });

  it.each(['/', '/rooms/ABCDI', '/rooms/ABCD', '/rooms/ABCDE/other'])('answers 404 JSON for %s', async (path) => {
    const response = await http(path);
    expect(response.status).toBe(404);
    expect(response.headers.get('Content-Type')).toContain('application/json');
  });

  it('answers 426 to a Connection request without a WebSocket upgrade', async () => {
    const code = await newRoom();
    expect((await http(`/rooms/${code}/connection`)).status).toBe(426);
  });

  it('allows any origin and answers a preflight with 204', async () => {
    expect((await http('/rooms', { method: 'POST' })).headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect((await http('/nowhere')).headers.get('Access-Control-Allow-Origin')).toBe('*');
    const preflight = await http('/rooms', { method: 'OPTIONS' });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});

describe('Connection errors', () => {
  it('answers helloFirst to a message before hello', async () => {
    const client = await Client.open(await newRoom());
    client.send({ type: 'sit', seat: 0, ref: 'r1' });
    expect(await client.next('error')).toMatchObject({ code: 'helloFirst', ref: 'r1' });
    client.close();
  });

  it('answers badMessage to a message that is too large or binary', async () => {
    const [client] = await Client.join(await newRoom(), 'Ada');
    client.ws.send(JSON.stringify({ type: 'sit', seat: 0, pad: 'x'.repeat(16 * 1024) }));
    expect(await client.next('error')).toMatchObject({ code: 'badMessage' });
    client.ws.send(new TextEncoder().encode(JSON.stringify({ type: 'leaveSeat' })));
    expect(await client.next('error')).toMatchObject({ code: 'badMessage' });
    client.close();
  });

  it('accepts an empty ref and echoes it on an error', async () => {
    const [client] = await Client.join(await newRoom(), 'Ada');
    client.send({ type: 'leaveSeat', ref: '' });
    expect(await client.next('error')).toMatchObject({ code: 'notSeated', ref: '' });
    client.close();
  });

  it('answers badMessage to a second hello', async () => {
    const [client] = await Client.join(await newRoom(), 'Ada');
    client.send({ type: 'hello', name: 'Ada' });
    expect(await client.next('error')).toMatchObject({ code: 'badMessage' });
    client.close();
  });
});

describe('guests', () => {
  it('welcomes with protocol 1 and the map', async () => {
    const [client, welcome] = await Client.join(await newRoom(), 'Ada');
    expect(welcome.protocol).toBe(1);
    expect(welcome.map.id).toBe('stub');
    client.close();
  });

  it('answers a ping with a pong, before and after hello', async () => {
    const code = await newRoom();
    const client = await Client.open(code);
    client.ws.send('{"type":"ping"}');
    await client.next('pong');
    client.send({ type: 'hello', name: 'Ada' });
    await client.next('welcome');
    client.ws.send('{"type":"ping"}');
    await client.next('pong');
    client.close();
  });

  it("sends a hello's room change to all of the Guest's Connections, the new one too", async () => {
    const code = await newRoom();
    const [first, welcome] = await Client.join(code, 'Ada');
    first.send({ type: 'sit', seat: 0 });
    await first.next('room', (m) => m.room.seats[0]?.guestId !== null);
    const [second] = await Client.join(code, 'Ada L', welcome.token);
    expect((await first.next('room')).room.guests[0]?.name).toBe('Ada L');
    expect((await second.next('room')).room.guests[0]?.name).toBe('Ada L');
    first.close();
    second.close();
  });

  it('keeps a Guest connected while one of their Connections is open', async () => {
    const code = await newRoom();
    const [bo] = await Client.join(code, 'Bo');
    const [first, welcome] = await Client.join(code, 'Ada');
    const ada = welcome.guestId;
    const [second] = await Client.join(code, 'Ada', welcome.token);
    const adaConnected = (m: Message<'room'>) => m.room.guests.find((guest) => guest.id === ada)?.connected;

    first.close();
    await first.gone;
    // A request that makes a room message for everybody: anything the close caused comes before it.
    second.send({ type: 'sit', seat: 2 });
    const afterOne = await bo.next('room', (m) => m.room.seats[2]?.guestId !== null);
    expect(adaConnected(afterOne)).toBe(true);
    expect(bo.received.filter((m) => m.type === 'room').every((m) => adaConnected(m) !== false)).toBe(true);

    second.close();
    expect(adaConnected(await bo.next('room', (m) => adaConnected(m) === false))).toBe(false);
    bo.close();
  });

  it('removes a Guest without a Seat whose Connection closes; their old Guest token makes a new Guest', async () => {
    const code = await newRoom();
    const [ada, adaWelcome] = await Client.join(code, 'Ada');
    const [cy, cyWelcome] = await Client.join(code, 'Cy');
    await ada.next('room', (m) => m.room.guests.length === 2);
    cy.close();
    const room = await ada.next('room', (m) => m.room.guests.length === 1);
    expect(room.room.guests.map((guest) => guest.id)).toEqual([adaWelcome.guestId]);
    const [cy2, welcome] = await Client.join(code, 'Cy', cyWelcome.token);
    expect(welcome.guestId).not.toBe(cyWelcome.guestId);
    expect(welcome.token).not.toBe(cyWelcome.token);
    ada.close();
    cy2.close();
  });
});

// These tests share one room and run in order; each one continues the game
// the one before it left. Do not run one of them alone (no .only or -t).
describe('a game', () => {
  let code: string;
  let ada: Client;
  let bo: Client;
  let adaWelcome: Message<'welcome'>;
  let boWelcome: Message<'welcome'>;
  /** The updates Ada and Bo got for Ada's first Deck draw. */
  let adaDraw: Message<'update'>;
  let boDraw: Message<'update'>;
  /** Every Connection a Player used in this Game, with the Player it belongs to. */
  const players: { client: Client; player: string }[] = [];

  afterAll(() => {
    ada?.close();
    bo?.close();
  });

  it('starts, and each Player gets only their own Player view', async () => {
    code = await newRoom();
    [ada, adaWelcome] = await Client.join(code, 'Ada');
    [bo, boWelcome] = await Client.join(code, 'Bo');
    players.push({ client: ada, player: 's0' }, { client: bo, player: 's1' });
    expect(boWelcome.room.guests.map((guest) => guest.name)).toEqual(['Ada', 'Bo']);
    expect(boWelcome.room.hostId).toBe(adaWelcome.guestId);

    ada.send({ type: 'sit', seat: 0 });
    await bo.next('room', (m) => m.room.seats[0]?.guestId !== null);
    bo.send({ type: 'sit', seat: 1 });
    await ada.next('room', (m) => m.room.seats[1]?.guestId !== null);
    ada.send({ type: 'start' });

    for (const client of [ada, bo]) await client.next('room', (m) => m.room.status === 'playing');
    expect(await ada.next('update')).toMatchObject({ events: [], view: { me: { id: 's0' } }, legal: [{ type: 'drawDeck' }] });
    expect(await bo.next('update')).toMatchObject({ events: [], view: { me: { id: 's1' } }, legal: [] });
  });

  it('sends an illegal Action error only to its sender, with its ref and Rule error code', async () => {
    bo.send({ type: 'action', action: { type: 'drawDeck' }, ref: 'bo-1' });
    expect(await bo.next('error')).toMatchObject({ code: 'illegalAction', ref: 'bo-1', rule: 'notYourTurn' });

    // Ada's next action is answered after anything Bo's message caused, so no error may come before it.
    ada.send({ type: 'action', action: { type: 'drawDeck' } });
    adaDraw = await ada.next('update', (m) => m.events.length > 0);
    expect(ada.received.some((m) => m.type === 'error')).toBe(false);
    boDraw = await bo.next('update', (m) => m.events.length > 0);
    expect(adaDraw.view?.currentPlayer).toBe('s1');
    expect(adaDraw.legal).toEqual([]);
    expect(boDraw.legal).toEqual([{ type: 'drawDeck' }]);
  });

  it('hides a Deck draw from everybody; the drawer sees her Train card only in her own hand', () => {
    expect(adaDraw.events[0]).toMatchObject({ type: 'cardDrawn', player: 's0', card: 'hidden' });
    expect(boDraw.events[0]).toMatchObject({ type: 'cardDrawn', player: 's0', card: 'hidden' });
    expect(adaDraw.view?.me.id).toBe('s0');
    expect(Object.values(adaDraw.view?.me.hand ?? {}).reduce((sum, n) => sum + n, 0)).toBe(1);
    expect(boDraw.view?.me.id).toBe('s1');
  });

  it('tells the Room when Bo disconnects, and the Game waits for him', async () => {
    bo.close();
    const room = await ada.next('room', (m) => m.room.guests.some((guest) => guest.id === boWelcome.guestId && !guest.connected));
    expect(room.room.seats[1]?.guestId).toBe(boWelcome.guestId);
    expect(room.room.guests.find((guest) => guest.id === boWelcome.guestId)).toMatchObject({ name: 'Bo', seat: 1 });
    // It is Bo's Turn, and nobody plays it for him.
    ada.send({ type: 'action', action: { type: 'drawDeck' }, ref: 'ada-wait' });
    expect(await ada.next('error', (m) => m.ref === 'ada-wait')).toMatchObject({ code: 'illegalAction', rule: 'notYourTurn' });
  });

  it('keeps the Game through a restart, and Bo comes back with his Guest token', async () => {
    ada.close();
    await worker.dispose();
    await startWorker();

    const [bo2, welcome] = await Client.join(code, 'Bo', boWelcome.token);
    bo = bo2;
    players.push({ client: bo, player: 's1' });
    expect(welcome.guestId).toBe(boWelcome.guestId);
    expect(welcome.room.status).toBe('playing');
    expect(welcome.room.guests.find((guest) => guest.id === welcome.guestId)?.seat).toBe(1);
    const update = await bo.next('update');
    expect(update.events).toEqual([]);
    expect(update.view?.me.id).toBe('s1');
    expect(update.view?.currentPlayer).toBe('s1');
    expect(update.legal).toEqual([{ type: 'drawDeck' }]);
  }, 30_000);

  it('sent each Player only their own Player view, in every update of the Game', () => {
    for (const { client, player } of players) {
      const updates = client.received.flatMap((m) => (m.type === 'update' ? [m] : []));
      expect(updates.length).toBeGreaterThan(0);
      for (const update of updates) expect(update.view?.me.id).toBe(player);
    }
  });
});
