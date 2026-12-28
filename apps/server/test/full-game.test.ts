// Whole Games of 2, 3 and 4 Players at full speed: the real client
// (apps/client/src/room.ts) over real WebSockets against the real server in
// local workerd. No browser.
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { US_MAP } from '@rallare/maps';
import { RoomClient } from '../../client/src/room.js';
import type { SeatState } from '../../client/src/table-state.js';
import type { Created, GameMessage, ServerMessage } from '../src/protocol.js';
import { LocalServer } from './local-server.js';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 30_000 });

/** Every WebSocket opened so far, with what it received. */
const sockets: { ws: WebSocket; got: string[] }[] = [];
const RealWebSocket = globalThis.WebSocket;
vi.stubGlobal('WebSocket', class extends RealWebSocket {
  constructor(url: string | URL) {
    super(url);
    const got: string[] = [];
    sockets.push({ ws: this, got });
    this.addEventListener('message', (e) => got.push(String(e.data)));
  }
});
// Each person has their own browser, so no Guest token is shared here.
vi.stubGlobal('localStorage', undefined);

const server = new LocalServer();
beforeAll(async () => {
  await server.start();
  vi.stubGlobal('location', new URL(server.base));
});
afterAll(() => server.remove());

interface Person {
  name: string;
  room: RoomClient;
  /** Everything this person's browser ever received. */
  received(): ServerMessage[];
  dropConnection(): void;
}

/** `token`: what this person's own browser has stored for the Room. The page reads it once, when it opens. */
function open(name: string, code: string, token: string | null = null): Person {
  const mine: typeof sockets = [];
  vi.stubGlobal('localStorage', { getItem: () => token, setItem() {}, removeItem() {} });
  const room = new RoomClient(code);
  vi.stubGlobal('localStorage', undefined);
  const connect = room as unknown as { open(): void };
  const original = connect.open.bind(room);
  connect.open = () => { original(); mine.push(sockets.at(-1)!); };
  room.connect();
  return {
    name,
    room,
    received: () => mine.flatMap((s) => s.got).map((text) => JSON.parse(text) as ServerMessage),
    dropConnection: () => mine.at(-1)!.ws.close(),
  };
}

const until = (what: () => unknown, timeout = 10_000) => vi.waitUntil(what, { timeout, interval: 1 });

/** Goes through the Lobby as people do, up to the start of the Game. */
async function sitDown(names: string[]): Promise<{ code: string; people: Person[] }> {
  const { code, token } = await (await server.createRoom({ name: names[0] })).json() as Created;
  const people = [open(names[0]!, code, token)];
  for (const name of names.slice(1)) {
    const friend = open(name, code);
    await until(() => friend.room.current.lobby);
    expect(friend.room.current.lobby!.you).toBeNull();
    friend.room.sendLobby({ type: 'join', name });
    await until(() => friend.room.current.lobby!.you);
    friend.room.sendLobby({ type: 'ready', ready: true });
    people.push(friend);
  }
  await until(() => people[0]!.room.current.lobby?.seats.filter((s) => s.ready).length === names.length);
  people[0]!.room.sendLobby({ type: 'start' });
  await until(() => people.every((p) => p.room.current.state));
  return { code, people };
}

const mustAct = (s: SeatState) => s.view.me.pendingTickets.length > 0 || s.legal !== null;

/** A quick, plain player: claims the longest Route it can pay for, else draws. */
function act({ room }: Person): boolean {
  const s = room.current.state!;
  const { legal, view } = s;
  if (view.me.pendingTickets.length > 0) return room.send({ type: 'keepTickets', ticketIds: view.me.pendingTickets.slice(0, s.keepAtLeast) });
  const length = (id: string) => US_MAP.routes.find((r) => r.id === id)!.length;
  const route = Object.keys(legal!.payments).sort((a, b) => length(b) - length(a))[0];
  if (route) return room.send({ type: 'claimRoute', routeId: route, cards: legal!.payments[route]![0]!.cards });
  if (legal!.deck) return room.send({ type: 'drawDeck' });
  const index = legal!.market.indexOf(true);
  return room.send(index >= 0 ? { type: 'drawMarket', index } : { type: 'drawTickets' });
}

/** Plays until everybody sees the end. `after` runs after each Action. */
async function play(people: Person[], after: (actions: number) => Promise<void> | void = () => {}): Promise<number> {
  for (let actions = 1; ; actions++) {
    // Every Action reaches everybody before the next one.
    await until(() => new Set(people.map((p) => fingerprint(p))).size === 1);
    if (people.every((p) => p.room.current.state!.final)) return actions;
    const person = people.find((p) => mustAct(p.room.current.state!))!;
    const { version } = person.room.current;
    act(person);
    await until(() => person.room.current.version > version);
    expect(person.room.current.problem).toBeNull();
    await after(actions);
  }
}

/** The public facts of the Game, as one person sees them. Everybody must see the same. */
function fingerprint({ room }: Person): string {
  const s = room.current.state!;
  return JSON.stringify([s.turns, s.log, s.lines, s.seats, s.view.currentPlayer, s.view.phase, s.view.market, s.view.deckSize, s.view.claims, s.final]);
}

/** Every Destination ticket this person's browser ever heard of was in their own hand, until the Final score shows them all. */
function expectNothingHidden(person: Person): void {
  expect(person.received().filter((m) => m.type === 'game').length).toBeGreaterThan(50);
  for (const message of person.received()) {
    const text = JSON.stringify(message);
    expect(text).not.toMatch(/"(deck|rng|seed|discard|ticketPile)":/);
    if (message.type !== 'game' || message.final) continue;
    const { me } = message.view;
    const own = new Set([...me.tickets, ...me.pendingTickets]);
    const { hand: _hand, tickets: _tickets, pendingTickets: _pending, ...restOfMe } = me;
    const rest = JSON.stringify({ ...message, view: { ...message.view, me: restOfMe } } satisfies Omit<GameMessage, 'view'> & { view: object });
    for (const { id } of US_MAP.tickets) if (!own.has(id)) expect(rest).not.toContain(`"${id}"`);
    expect(rest).not.toContain('"hand"');
  }
}

it.each([2, 3, 4])('plays a whole Game with %i Players', async (count) => {
  const { people } = await sitDown(['Ada', 'Bo', 'Cy', 'Di'].slice(0, count));
  const started = performance.now();
  const actions = await play(people);
  const largest = Math.max(...people[0]!.received().map((m) => JSON.stringify(m).length));
  console.log(`${count} Players: ${actions} Actions, ${((performance.now() - started) / actions).toFixed(1)} ms each, largest message ${largest} characters`);
  const { final, seats, log } = people[0]!.room.current.state!;
  expect(final!.map((f) => f.player)).toEqual(seats.map((s) => s.id));
  expect(final!.some((f) => f.rank === 1 && f.total > 0)).toBe(true);
  expect(log.at(-1)!.text).toBe('The Game is over.');
  for (const person of people) expectNothingHidden(person);
});

it('goes on after a lost Connection and a server restart, and plays again in the same Room', async () => {
  const { code, people } = await sitDown(['Ada', 'Bo', 'Cy']);
  /** Breaks some Connections and waits until everybody has a new picture with every Player in it. */
  const breaks = async (what: () => Promise<void> | void) => {
    const seen = people.map((p) => p.room.current.version);
    await what();
    await until(() => people.every((p, i) => p.room.current.version > seen[i]! && p.room.current.state!.seats.every((s) => s.connected)), 20_000);
  };
  await play(people, async (actions) => {
    if (actions === 30) {
      await breaks(async () => {
        people[1]!.dropConnection();
        await until(() => people[0]!.room.current.state!.seats[1]!.connected === false);
      });
    }
    if (actions === 60) {
      const before = fingerprint(people[0]!);
      await breaks(() => server.restart());
      expect(fingerprint(people[0]!)).toBe(before);
    }
  });
  const stranger = open('Eve', code);
  await until(() => stranger.room.current.gone === 'playing');

  // Bo plays again; Ada still looks at the End screen.
  people[1]!.room.playAgain();
  await until(() => people.every((p) => p.room.current.lobby) && stranger.room.current.lobby);
  expect(stranger.room.current.gone).toBeNull();
  expect(people[0]!.room.current.state!.final).not.toBeNull();
  for (const person of people) {
    person.room.backToLobby();
    person.room.sendLobby({ type: 'ready', ready: true });
  }
  await until(() => people[0]!.room.current.lobby!.seats.every((s) => s.ready));
  people[0]!.room.sendLobby({ type: 'start' });
  await until(() => people.every((p) => p.room.current.state?.turns === 0));
  await play(people);
});
