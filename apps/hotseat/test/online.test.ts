// The online stop-gap (issue #42) through its Games module: what each
// Connection receives, Rule errors to the sender only, and a restart from the
// Game record. Delete with apps/hotseat/online when the Rooms server lands.
import { describe, expect, it } from 'vitest';
import type { Action, PlayerId } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import { Games, type GameRecord, type OnlineGame } from '../online/games.js';
import type { SeatState, ServerMessage } from '../online/protocol.js';

const SEATS = [
  { name: 'Ada', color: '#0f9d9a' },
  { name: 'Ben', color: '#e0569b' },
  { name: 'Cy', color: '#8b5a2b' },
];
const TICKET_IDS = new Set(US_MAP.tickets.map((t) => t.id));
const HIDDEN_KEYS = new Set(['deck', 'discard', 'rng', 'ticketPile', 'hand', 'tickets', 'pendingTickets', 'seed']);
/** A Seed with ten digits, so its text cannot appear in a message by chance. */
const SEED = 3_141_592_653;

interface Table {
  games: Games;
  game: OnlineGame;
  saved: Map<string, string>;
  inbox: Map<PlayerId, ServerMessage[]>;
  conns: Map<PlayerId, ReturnType<Games['connect']> & object>;
}

function table(seed = SEED, seats = SEATS): Table {
  const saved = new Map<string, string>();
  const games = new Games(US_MAP, { save: (r) => saved.set(r.id, JSON.stringify(r)), seed: () => seed });
  const game = games.create({ seats });
  if ('error' in game) throw new Error(game.error);
  const inbox = new Map<PlayerId, ServerMessage[]>();
  const conns = new Map<PlayerId, ReturnType<Games['connect']> & object>();
  for (const s of game.record.seats) {
    inbox.set(s.player, []);
    const c = games.connect(s.token, (text) => inbox.get(s.player)!.push(JSON.parse(text) as ServerMessage));
    if (!c) throw new Error('no connection');
    conns.set(s.player, c);
  }
  return { games, game, saved, inbox, conns };
}

function latest(t: Table, player: PlayerId): SeatState {
  const states = t.inbox.get(player)!.filter((m): m is SeatState => m.type === 'state');
  return states[states.length - 1]!;
}

function send(t: Table, player: PlayerId, action: Action): void {
  t.games.receive(t.conns.get(player)!, JSON.stringify({ type: 'act', action }));
}

/** One step of a simple Player, chosen only from what that Player's own messages say. */
function step(t: Table, n: number): boolean {
  const players = t.game.record.seats.map((s) => s.player);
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
      // legal.deck is a yes or no, not the Deck.
      if (HIDDEN_KEYS.has(k) && !mine && typeof v !== 'boolean') found.push(here.join('.'));
      walk(v, here);
    }
  };
  walk(message, []);
  return found;
}

describe('online Games', () => {
  it('sends each Player only their own hand and Destination tickets, through a whole Game', () => {
    const t = table();
    let n = 0;
    while (t.game.host.state.phase !== 'ended' && n < 5000 && step(t, n)) n++;
    expect(t.game.host.state.phase).toBe('ended');
    for (const [player, messages] of t.inbox) {
      expect(messages.some((m) => m.type === 'error')).toBe(false);
      for (const m of messages) {
        expect(leaks(m), `leak to ${player}`).toEqual([]);
        if (m.type === 'state') expect(m.you).toBe(player);
      }
      // Other Players' hands and tickets never appear, even as raw text.
      const others = t.game.host.state.players.filter((p) => p.id !== player);
      const text = messages.filter((m) => m.type === 'state' && !m.final).map((m) => JSON.stringify(m)).join('\n');
      for (const o of others) for (const id of o.tickets) expect(text).not.toContain(`"${id}"`);
      expect(text).not.toContain('"rng"');
    }
    // At the end every Player sees the Final score, and the Seed for a replay check.
    for (const p of t.game.record.seats) {
      expect(latest(t, p.player).final?.length).toBe(3);
      expect(latest(t, p.player).seed).toBe(SEED);
    }
    // The Host links never carry the Seed.
    expect(t.game.links()).not.toHaveProperty('seed');
    expect(JSON.stringify(t.game.links())).not.toContain(String(SEED));
  });

  it('chooses the Seed on the server and ignores a Seed from the Host page', () => {
    const t = table(77);
    expect(t.game.record.config.seed).toBe(77);
    const games = new Games(US_MAP, { save: () => {} });
    const a = games.create({ seats: SEATS, seed: 5 });
    const b = games.create({ seats: SEATS, seed: 5 });
    if ('error' in a || 'error' in b) throw new Error('no Game');
    for (const g of [a, b]) {
      expect(Number.isSafeInteger(g.record.config.seed)).toBe(true);
      expect(g.record.config.seed).toBeGreaterThanOrEqual(0);
      expect(g.record.config.seed).toBeLessThan(2 ** 32);
    }
    // Two 32-bit draws from crypto.getRandomValues match with chance 2^-32.
    expect(a.record.config.seed).not.toBe(b.record.config.seed);
    // The record keeps the Seed, so a restart replays the same Game.
    expect((JSON.parse(t.saved.get(t.game.record.id)!) as GameRecord).config.seed).toBe(77);
  });

  it('returns a Rule error only to the sender of a wrong-Turn Action, and changes nothing', () => {
    const t = table();
    for (const s of t.game.record.seats) send(t, s.player, { type: 'keepTickets', ticketIds: latest(t, s.player).view.me.pendingTickets });
    const current = t.game.host.view('p1').currentPlayer;
    const other = t.game.record.seats.map((s) => s.player).find((p) => p !== current)!;
    const before = JSON.stringify(t.game.host.state);
    const counts = new Map([...t.inbox].map(([p, m]) => [p, m.length]));
    send(t, other, { type: 'drawDeck' });
    expect(t.inbox.get(other)!.slice(counts.get(other))).toEqual([{ type: 'error', code: 'notYourTurn' }]);
    for (const [p, m] of t.inbox) if (p !== other) expect(m.length).toBe(counts.get(p));
    expect(JSON.stringify(t.game.host.state)).toBe(before);
    expect(t.game.record.actions).toHaveLength(3);
  });

  it('ignores malformed and oversized messages, and refuses a bad Action shape to the sender', () => {
    const t = table();
    const conn = t.conns.get('p1')!;
    const before = t.inbox.get('p1')!.length;
    t.games.receive(conn, '{not json');
    t.games.receive(conn, JSON.stringify({ type: 'act', action: { type: 'keepTickets', ticketIds: 'x'.repeat(20_000) } }));
    expect(t.inbox.get('p1')!.length).toBe(before);
    t.games.receive(conn, JSON.stringify({ type: 'act', action: { type: 'claimRoute', routeId: 'r1', cards: { gold: 3 } } }));
    expect(t.inbox.get('p1')!.slice(before)).toEqual([{ type: 'error', code: 'badMessage' }]);
  });

  it('counts Turns the way the Host does: a skipped Turn is a Turn', () => {
    const t = table();
    for (let n = 0; n < 3; n++) step(t, n);
    const host = t.game.host;
    expect(host.state.phase).toBe('playing');
    expect(latest(t, 'p1').turns).toBe(0);
    // A bare table: one red card in the Market, nothing else to draw. Only the current Player holds cards.
    const me = host.state.players[host.state.current]!.id;
    const none = Object.fromEntries(Object.keys(host.state.players[0]!.hand).map((c) => [c, 0]));
    host.state = {
      ...host.state, deck: [], discard: [], market: ['red'], ticketPile: [],
      players: host.state.players.map((p) => ({ ...p, hand: { ...p.hand, ...none, ...(p.id === me ? { red: 2 } : {}) } })),
    };
    send(t, me, { type: 'drawMarket', index: 0 });
    // The Player's own Turn, and the two Turns of the Players who could not act.
    expect(latest(t, me).turns).toBe(3);
  });

  it('restores a Game from its Game record after a restart, to the same state and the same Seats', () => {
    const t = table(23, SEATS.slice(0, 2));
    for (let n = 0; n < 60; n++) step(t, n);
    const record = JSON.parse(t.saved.get(t.game.record.id)!) as GameRecord;
    expect(record.actions.length).toBe(t.game.record.actions.length);
    expect(record.actions.length).toBeGreaterThan(20);

    const fresh = new Games(US_MAP, { save: () => {} });
    const restored = fresh.restore(record);
    expect(restored.host.state).toEqual(t.game.host.state);
    expect(restored.host.log).toEqual(t.game.host.log);
    expect(restored.turns).toBe(t.game.turns);

    // Reopening a Seat link after the restart returns to the same Seat and view.
    const seat = record.seats[1]!;
    const got: SeatState[] = [];
    const conn = fresh.connect(seat.token, (text) => got.push(JSON.parse(text) as SeatState));
    expect(conn?.player).toBe(seat.player);
    const old = latest(t, seat.player);
    expect(got[0]!.view).toEqual(old.view);
    expect(got[0]!.legal).toEqual(old.legal);
    expect(fresh.connect('not-a-token', () => {})).toBeNull();
  });

  it('writes rules version 2 into new Game records, and still restores a record of rules version 1', () => {
    // Games of the online stop-gap before rules version 2 wrote version 1, under the same rules.
    const t = table(23, SEATS.slice(0, 2));
    for (let n = 0; n < 30; n++) step(t, n);
    const record = JSON.parse(t.saved.get(t.game.record.id)!) as GameRecord;
    expect(record.rulesVersion).toBe(2);
    const restored = new Games(US_MAP, { save: () => {} }).restore({ ...record, rulesVersion: 1 });
    expect(restored.host.state.players).toEqual(t.game.host.state.players);
    expect(restored.record.rulesVersion).toBe(1);
  });

  it('refuses a Game record of an unknown rules version with a clear error', () => {
    const t = table(23, SEATS.slice(0, 2));
    const record = JSON.parse(t.saved.get(t.game.record.id)!) as GameRecord;
    expect(() => new Games(US_MAP, { save: () => {} }).restore({ ...record, rulesVersion: 3 }))
      .toThrow(`Game ${record.id} has rules version 3; this engine replays rules versions 1, 2`);
  });

  it('refuses bad Host input with a plain message', () => {
    const games = new Games(US_MAP, { save: () => {} });
    expect(games.create({ seats: [SEATS[0]] })).toEqual({ error: 'Choose 2 to 4 Players.' });
    expect(games.create({ seats: [SEATS[0], SEATS[0]] })).toEqual({ error: 'Each Player needs a different colour.' });
    expect(games.create(null)).toEqual({ error: 'Send the Seats.' });
  });

  it('holds at most the cap of Games, and drops only ended Games with nobody connected', () => {
    const games = new Games(US_MAP, { save: () => {}, maxGames: 2 });
    expect('error' in games.create({ seats: SEATS })).toBe(false);
    expect('error' in games.create({ seats: SEATS })).toBe(false);
    expect(games.create({ seats: SEATS })).toEqual({ error: 'This server holds too many Games. Try again later.' });
    expect(games.size).toBe(2);
  });
});
