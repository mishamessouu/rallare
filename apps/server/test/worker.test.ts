// The Worker and the Durable Object in local workerd: what only a real
// server can show. The rules of a Room are in room.test.ts, whole Games in
// full-game.test.ts.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Created, ServerMessage } from '../src/protocol.js';
import { LocalServer } from './local-server.js';

vi.setConfig({ testTimeout: 20_000, hookTimeout: 30_000 });

const server = new LocalServer();
beforeAll(() => server.start());
afterAll(() => server.remove());

async function newRoom(on = server): Promise<Created> {
  const response = await on.createRoom({ name: 'Ada' }, `10.1.0.${Math.floor(Math.random() * 250)}`);
  expect(response.status).toBe(201);
  return await response.json() as Created;
}

/** One raw Connection. */
class Client {
  readonly got: ServerMessage[] = [];
  readonly raw: string[] = [];
  closed = false;
  readonly ws: WebSocket;

  constructor(code: string, on = server) {
    this.ws = new WebSocket(`${on.base.replace('http', 'ws')}/rooms/${code}/connection`);
    this.ws.onmessage = (e) => {
      this.raw.push(String(e.data));
      this.got.push(JSON.parse(String(e.data)) as ServerMessage);
    };
    this.ws.onclose = () => { this.closed = true; };
    this.ws.onerror = () => {};
  }

  async say(message: unknown): Promise<this> {
    await vi.waitUntil(() => this.ws.readyState === WebSocket.OPEN, 5000);
    this.ws.send(typeof message === 'string' ? message : JSON.stringify(message));
    return this;
  }

  /** Waits until some message received so far has these fields. */
  async sees(message: object): Promise<void> {
    await vi.waitFor(() => expect(this.got).toContainEqual(expect.objectContaining(message)), 5000);
  }
}

describe('pages', () => {
  it.each(['/', '/r/KXMRT', '/r/KXMRT.', '/tutorial'])('serves the client at %s with security headers', async (path) => {
    const response = await fetch(server.base + path, { headers: { 'Sec-Fetch-Mode': 'navigate' } });
    expect(await response.text()).toContain('<title>rallare</title>');
    expect(response.headers.get('Content-Security-Policy')).toContain("default-src 'self'");
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });
});

it('answers 404 for a file that is gone, and lets no browser keep that answer', async () => {
  const response = await fetch(`${server.base}/assets/App-OLDHASH.js`);
  expect(response.status).toBe(404);
  expect(response.headers.get('Cache-Control') ?? '').not.toContain('immutable');
});

describe('Rooms', () => {
  it('makes a Room and knows its Host by the Guest token', async () => {
    const { code, token } = await newRoom();
    const host = await new Client(code.toLowerCase()).say({ type: 'hello', token });
    await host.sees({ type: 'lobby', code, seats: [expect.objectContaining({ name: 'Ada', connected: true })] });
  });

  it.each([{}, { name: 7 }, { name: '  ' }, { name: 'x'.repeat(2000) }, null])('refuses a Room for a bad name (%#)', async (body) => {
    const response = await server.createRoom(body, '10.2.0.1');
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'badName' });
  });

  it('limits how many Rooms one address can make', async () => {
    const statuses = [];
    for (let i = 0; i < 25; i++) statuses.push((await server.createRoom({ name: 'Ada' }, '10.3.0.1')).status);
    expect(statuses.slice(0, 20)).toEqual(Array(20).fill(201));
    expect(statuses).toContain(429);
  });

  it.each(['ABCDE', 'nonsense'])('says noRoom for %s and closes', async (code) => {
    const client = new Client(code);
    await client.sees({ type: 'gone', reason: 'noRoom' });
    await vi.waitUntil(() => client.closed, 5000);
  });

  it('answers other requests under /rooms with 404', async () => {
    for (const path of ['/rooms', '/rooms/ABCDE', '/rooms/ABCDE/connection']) expect((await fetch(server.base + path)).status).toBe(404);
  });
});

describe('Connections', () => {
  it('wants hello first and only once, and answers a ping at any time', async () => {
    const { code } = await newRoom();
    const client = await new Client(code).say('{"type":"ping"}');
    await vi.waitFor(() => expect(client.raw).toEqual(['{"type":"pong"}']), 5000);
    await client.say({ type: 'join', name: 'Bo' });
    await client.sees({ type: 'error', code: 'badMessage' });
    await client.say({ type: 'hello' });
    await client.sees({ type: 'lobby', you: null });
    await client.say({ type: 'hello' });
    await vi.waitFor(() => expect(client.got.filter((m) => m.type === 'error')).toHaveLength(2), 5000);
  });

  it('keeps a Guest connected while one of their two tabs is open', async () => {
    const { code, token } = await newRoom();
    const [one, two] = [await new Client(code).say({ type: 'hello', token }), await new Client(code).say({ type: 'hello', token })];
    const friend = await new Client(code).say({ type: 'hello' });
    const connected = () => friend.got.flatMap((m) => (m.type === 'lobby' ? [m.seats[0]!.connected] : [])).at(-1);
    await vi.waitUntil(() => connected() === true && two.got.length > 1, 5000);
    one.ws.close();
    await two.say({ type: 'name', name: 'Ada L' });
    await friend.sees({ seats: [expect.objectContaining({ name: 'Ada L', connected: true })] });
    two.ws.close();
    await vi.waitUntil(() => connected() === false, 5000);
  });

  it('closes the Connection of a removed Guest', async () => {
    const { code, token } = await newRoom();
    const host = await new Client(code).say({ type: 'hello', token });
    const bo = await (await new Client(code).say({ type: 'hello' })).say({ type: 'join', name: 'Bo' });
    await vi.waitUntil(() => host.got.some((m) => m.type === 'lobby' && m.seats.length === 2), 5000);
    const lobby = host.got.at(-1) as Extract<ServerMessage, { type: 'lobby' }>;
    await host.say({ type: 'remove', seat: lobby.seats[1]!.id });
    await bo.sees({ type: 'gone', reason: 'removed' });
    await vi.waitUntil(() => bo.closed, 5000);
  });

  it('closes a Connection that floods the Room, and caps the Connections of one Room without closing a Guest', async () => {
    const { code, token } = await newRoom();
    const host = await new Client(code).say({ type: 'hello', token });
    await host.sees({ type: 'lobby' });
    const flood = await new Client(code).say({ type: 'hello' });
    for (let i = 0; i < 350; i++) flood.ws.send('{}');
    await vi.waitUntil(() => flood.closed, 5000);
    const many = Array.from({ length: 26 }, () => new Client(code));
    await vi.waitUntil(() => many.every((c) => c.ws.readyState !== WebSocket.CONNECTING), 5000);
    await vi.waitUntil(() => many.filter((c) => c.ws.readyState !== WebSocket.OPEN).length >= 3, 5000);
    expect(host.closed).toBe(false);
    const back = await new Client(code).say({ type: 'hello', token });
    await back.sees({ type: 'lobby' });
    for (const c of many) c.ws.close();
  });
});

it('finds a Guest whose Connection died without a word, when somebody asks', async ({ onTestFinished }) => {
  const impatient = new LocalServer({ SILENT_MS: '1000' });
  onTestFinished(() => impatient.remove());
  await impatient.start();
  const { code, token } = await newRoom(impatient);
  const host = await new Client(code, impatient).say({ type: 'hello', token });
  const bo = await (await new Client(code, impatient).say({ type: 'hello' })).say({ type: 'join', name: 'Bo' });
  await host.sees({ seats: [expect.anything(), expect.objectContaining({ name: 'Bo', connected: true })] });
  // Only the Host pings from here on.
  for (let i = 0; i < 6; i++) {
    await new Promise((done) => setTimeout(done, 250));
    await host.say('{"type":"ping"}');
  }
  await host.say({ type: 'check' });
  await host.sees({ seats: [expect.anything(), expect.objectContaining({ name: 'Bo', connected: false })] });
  await vi.waitUntil(() => bo.closed, 5000);
  expect(host.closed).toBe(false);
});

it('deletes a Room when nothing has happened in it for its whole life', async ({ onTestFinished }) => {
  const shortLived = new LocalServer({ ROOM_LIFE_MS: '1500' });
  onTestFinished(() => shortLived.remove());
  await shortLived.start();
  const { code, token } = await newRoom(shortLived);
  const host = await new Client(code, shortLived).say({ type: 'hello', token });
  await host.sees({ type: 'lobby' });
  await host.sees({ type: 'gone', reason: 'noRoom' });
  await new Client(code, shortLived).sees({ type: 'gone', reason: 'noRoom' });
});

it('keeps a Room for its whole life after the last change, also when that change came early', async ({ onTestFinished }) => {
  const life = 4000;
  const shortLived = new LocalServer({ ROOM_LIFE_MS: String(life) });
  onTestFinished(() => shortLived.remove());
  await shortLived.start();
  const { code, token } = await newRoom(shortLived);
  const host = await new Client(code, shortLived).say({ type: 'hello', token });
  await new Promise((done) => setTimeout(done, life / 10));
  await host.say({ type: 'name', name: 'Ada L' });
  await host.sees({ seats: [expect.objectContaining({ name: 'Ada L' })] });
  const changed = Date.now();
  await vi.waitUntil(() => host.closed, 2 * life);
  expect(Date.now() - changed).toBeGreaterThanOrEqual(life - 100);
});
