// The Cloudflare stop-gap (issue #42) through its Room module: what each Seat
// Connection receives, a Durable Object that wakes from hibernation and replays
// its stored Game record, and the Seat token shape the Worker routes by.
// Delete with apps/hotseat/worker when the Rooms server lands.
import { describe, expect, it } from 'vitest';
import type { Action, PlayerId } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import type { GameRecord } from '../online/games.js';
import type { HostLinks, SeatState, ServerMessage } from '../online/protocol.js';
import { gameIdOf, Room, type SeatConnection, type RoomStore } from '../worker/room.js';

const SEATS = [
  { name: 'Ada', color: '#0f9d9a' },
  { name: 'Ben', color: '#e0569b' },
  { name: 'Cy', color: '#8b5a2b' },
];
const ID = '0123456789abcdef';
const TICKET_IDS = new Set(US_MAP.tickets.map((t) => t.id));
const HIDDEN_KEYS = new Set(['deck', 'discard', 'rng', 'ticketPile', 'hand', 'tickets', 'pendingTickets', 'seed']);
/** A Seed with ten digits, so its text cannot appear in a message by chance. */
const SEED = 3_141_592_653;

/** Stores what the SQLite store stores: the Game row once, then one JSON row per Action, appended. */
class MemoryStore implements RoomStore {
  game: string | null = null;
  actions: string[] = [];
  writes = 0;

  load(): GameRecord | null {
    if (!this.game) return null;
    return { ...(JSON.parse(this.game) as GameRecord), actions: this.actions.map((a) => JSON.parse(a) as GameRecord['actions'][number]) };
  }

  save(record: GameRecord): void {
    if (!this.game) { this.game = JSON.stringify({ ...record, actions: [] }); this.writes++; }
    for (const entry of record.actions.slice(this.actions.length)) { this.actions.push(JSON.stringify(entry)); this.writes++; }
  }
}

interface Table {
  store: MemoryStore;
  room: Room;
  links: HostLinks;
  connections: (SeatConnection & { inbox: ServerMessage[] })[];
}

function table(seed = SEED, seats = SEATS): Table {
  const store = new MemoryStore();
  const room = new Room(store, () => seed);
  const links = room.create(ID, { seats });
  if ('error' in links) throw new Error(links.error);
  const t: Table = { store, room, links, connections: [] };
  for (const s of links.seats) {
    const token = new URLSearchParams(s.path.split('?')[1]).get('seat')!;
    const player = room.seat(token)!;
    const inbox: ServerMessage[] = [];
    t.connections.push({ player, inbox, send: (text) => inbox.push(JSON.parse(text) as ServerMessage) });
    room.changed(t.connections);
  }
  return t;
}

function latest(t: Table, player: PlayerId): SeatState {
  const states = t.connections.find((s) => s.player === player)!.inbox.filter((m): m is SeatState => m.type === 'state');
  return states[states.length - 1]!;
}

function send(t: Table, player: PlayerId, action: Action): void {
  t.room.receive(t.connections.find((s) => s.player === player)!, t.connections, JSON.stringify({ type: 'act', action }));
}

/** One step of a simple Player, chosen only from what that Player's own messages say. */
function step(t: Table, n: number): boolean {
  const players = t.connections.map((s) => s.player);
  const choosing = players.find((p) => latest(t, p).view.me.pendingTickets.length > 0);
  if (choosing) {
    send(t, choosing, { type: 'keepTickets', ticketIds: latest(t, choosing).view.me.pendingTickets });
    return true;
  }
  const current = players.find((p) => latest(t, p).legal !== null);
  if (!current) return false;
  const legal = latest(t, current).legal!;
  const routes = Object.keys(legal.payments);
  const market = legal.market.findIndex((ok) => ok);
  if (latest(t, current).secondDraw) send(t, current, legal.deck ? { type: 'drawDeck' } : { type: 'drawMarket', index: market });
  else if (routes.length > 0 && n % 3 !== 0) send(t, current, { type: 'claimRoute', routeId: routes[0]!, cards: legal.payments[routes[0]!]![0]!.cards });
  else if (legal.drawTickets && n % 29 === 0) send(t, current, { type: 'drawTickets' });
  else if (legal.deck) send(t, current, { type: 'drawDeck' });
  else if (market >= 0) send(t, current, { type: 'drawMarket', index: market });
  else if (routes.length > 0) send(t, current, { type: 'claimRoute', routeId: routes[0]!, cards: legal.payments[routes[0]!]![0]!.cards });
  else return false;
  return true;
}

/** Every place in a message where hidden information could sit, except this Player's own. The Seed is hidden until the end. */
function leaks(message: ServerMessage, seed = SEED): string[] {
  if (message.type !== 'state' || message.final) return [];
  const found: string[] = [];
  if (JSON.stringify(message).includes(String(seed))) found.push(`the Seed ${seed}`);
  const own = new Set([...message.view.me.tickets, ...message.view.me.pendingTickets]);
  const walk = (value: unknown, path: string[]): void => {
    if (typeof value === 'string') {
      if (TICKET_IDS.has(value) && !own.has(value)) found.push(`${path.join('.')} = ${value}`);
      return;
    }
    if (!value || typeof value !== 'object') return;
    for (const [k, v] of Object.entries(value)) {
      const here = [...path, k];
      const mine = here.length === 3 && here[0] === 'view' && here[1] === 'me';
      if (HIDDEN_KEYS.has(k) && !mine && typeof v !== 'boolean') found.push(here.join('.'));
      walk(v, here);
    }
  };
  walk(message, []);
  return found;
}

describe('Cloudflare Room', () => {
  it('sends each Seat Connection only its own Player state through a whole Game, while the object hibernates and wakes', () => {
    const t = table();
    let n = 0;
    while (t.room.current!.host.state.phase !== 'ended' && n < 5000) {
      // Every 7 steps the Durable Object hibernates: a new Room on the same storage and the same connections.
      if (n % 7 === 6) t.room = new Room(t.store);
      if (!step(t, n)) break;
      n++;
    }
    const state = t.room.current!.host.state;
    expect(state.phase).toBe('ended');
    for (const s of t.connections) {
      expect(s.inbox.some((m) => m.type === 'error')).toBe(false);
      for (const m of s.inbox) {
        expect(leaks(m), `leak to ${s.player}`).toEqual([]);
        if (m.type === 'state') expect(m.you).toBe(s.player);
      }
      // Other Players' hands, tickets, the Deck order, and the rng state never appear, even as raw text.
      const text = s.inbox.filter((m) => m.type === 'state' && !m.final).map((m) => JSON.stringify(m)).join('\n');
      for (const o of state.players.filter((p) => p.id !== s.player)) for (const id of o.tickets) expect(text).not.toContain(`"${id}"`);
      expect(text).not.toContain('"rng"');
      expect(text).not.toContain('"deck":[');
      expect(latest(t, s.player).final?.length).toBe(3);
      // The end screen may show the Seed, for a replay check.
      expect(latest(t, s.player).seed).toBe(SEED);
    }
    // The Host links never carry the Seed, at creation or on a reload of the Host page.
    for (const links of [t.links, t.room.links(t.links.hostToken, t.connections)]) {
      expect(links).not.toHaveProperty('seed');
      expect(JSON.stringify(links)).not.toContain(String(SEED));
    }
    // The stored record keeps the Seed, so the Game replays after a wake.
    expect(JSON.parse(t.store.game!).config.seed).toBe(SEED);
    // One stored row per accepted Action, plus the Game row.
    expect(t.store.writes).toBe(t.store.actions.length + 1);
    expect(t.store.actions.length).toBe(t.room.current!.record.actions.length);
  });

  it('restores a Game from storage to the same state, log, and Seats', () => {
    const t = table(23, SEATS.slice(0, 2));
    for (let n = 0; n < 60; n++) step(t, n);
    const live = t.room.current!;
    expect(live.record.actions.length).toBeGreaterThan(20);

    const woken = new Room(t.store);
    const restored = woken.current!;
    expect(restored.host.state).toEqual(live.host.state);
    expect(restored.host.log).toEqual(live.host.log);
    expect(restored.turns).toBe(live.turns);

    // A Seat link opened after the wake returns to the same Seat and view.
    const seat = live.record.seats[1]!;
    expect(woken.seat(seat.token)).toBe(seat.player);
    const got: ServerMessage[] = [];
    woken.changed([{ player: seat.player, send: (text) => got.push(JSON.parse(text) as ServerMessage) }]);
    const state = got[0] as SeatState;
    expect(state.view).toEqual(latest(t, seat.player).view);
    expect(state.legal).toEqual(latest(t, seat.player).legal);
    expect(woken.seat('not-a-token')).toBeNull();
  });

  it('gives Seat and Host tokens that carry the Game id and a 128-bit secret', () => {
    const t = table();
    const tokens = [t.links.hostToken, ...t.links.seats.map((s) => new URLSearchParams(s.path.split('?')[1]).get('seat')!)];
    expect(new Set(tokens).size).toBe(4);
    for (const token of tokens) {
      expect(token).toMatch(/^0123456789abcdef-[0-9a-f]{32}$/);
      expect(gameIdOf(token)).toBe(ID);
    }
    expect(gameIdOf('0123456789abcdef')).toBeNull();
    expect(gameIdOf(`${ID}-${'0'.repeat(31)}`)).toBeNull();
    expect(t.room.links(t.links.hostToken, t.connections)?.seats.every((s) => s.connected)).toBe(true);
    expect(t.room.links(`${ID}-${'0'.repeat(32)}`, t.connections)).toBeNull();
    // A wrong Seat token with the right Game id gets no Seat.
    expect(t.room.seat(`${ID}-${'0'.repeat(32)}`)).toBeNull();
  });

  it('refuses a second Game in the same Room, a bad Game id, and bad Host input', () => {
    const t = table();
    expect(t.room.create(ID, { seats: SEATS })).toEqual({ error: 'This Game exists already.' });
    expect(new Room(new MemoryStore()).create('nope', { seats: SEATS })).toEqual({ error: 'No such Game.' });
    const five = [...SEATS, { name: 'D', color: '#8cc63f' }, { name: 'E', color: '#5b6b8c' }];
    expect(new Room(new MemoryStore()).create(ID, { seats: five })).toEqual({ error: 'Choose 2 to 4 Players.' });
    expect(new Room(new MemoryStore()).create(ID, { seats: SEATS.slice(0, 1) })).toEqual({ error: 'Choose 2 to 4 Players.' });
    // An empty Room answers nothing and stores nothing.
    const empty = new MemoryStore();
    const room = new Room(empty);
    expect(room.seat(`${ID}-${'0'.repeat(32)}`)).toBeNull();
    room.changed([]);
    expect(empty.game).toBeNull();
  });

  it('chooses the Seed on the server with a cryptographic source and ignores a Seed from the Host page', () => {
    const seeds = [0, 1].map(() => {
      const store = new MemoryStore();
      const links = new Room(store).create(ID, { seats: SEATS, seed: 5 });
      if ('error' in links) throw new Error(links.error);
      return (JSON.parse(store.game!) as GameRecord).config.seed;
    });
    for (const seed of seeds) {
      expect(Number.isSafeInteger(seed)).toBe(true);
      expect(seed).toBeGreaterThanOrEqual(0);
      expect(seed).toBeLessThan(2 ** 32);
    }
    // Two 32-bit draws match with chance 2^-32.
    expect(seeds[0]).not.toBe(seeds[1]);
  });

  it('ignores malformed, oversized, and keep-alive messages, and refuses a bad Action shape to the sender only', () => {
    const t = table();
    const [a, b] = t.connections;
    const before = [a!.inbox.length, b!.inbox.length];
    t.room.receive(a!, t.connections, '{not json');
    t.room.receive(a!, t.connections, 'ping');
    t.room.receive(a!, t.connections, JSON.stringify({ type: 'act', action: { type: 'keepTickets', ticketIds: 'x'.repeat(20_000) } }));
    expect(a!.inbox.length).toBe(before[0]);
    t.room.receive(a!, t.connections, JSON.stringify({ type: 'act', action: { type: 'claimRoute', routeId: 'r1', cards: { gold: 3 } } }));
    expect(a!.inbox.slice(before[0])).toEqual([{ type: 'error', code: 'badMessage' }]);
    expect(b!.inbox.length).toBe(before[1]);
    expect(t.store.actions).toHaveLength(0);
  });
});
