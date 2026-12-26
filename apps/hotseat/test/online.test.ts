// The online stop-gap (issues #42, #58) through its Room: the Lobby (create,
// join by the Join link, name, colour, Ready, start), what each Connection
// receives in the Game, Reconnect by Guest token, Play again, and the Node
// server's Rooms in memory. Delete with apps/hotseat/online when the Rooms
// server lands.
import { describe, expect, it } from 'vitest';
import { replay } from '../online/games.js';
import { cleanName, CODE_LENGTH, MAX_SEATS, NAME_MAX, newRoomCode, parseRoomCode, PLAYER_COLORS, Rooms, type NodeConnection, type RoomRecord } from '../online/rooms.js';
import type { LobbyState, SeatState, ServerMessage } from '../online/protocol.js';
import { COLOR_NAMES } from '../../client/src/words.js';
import { codeFromPath, NAME_MAX as PAGE_NAME_MAX, ROOM_CODE_LENGTH } from '../../client/src/room-link.js';
import { CODE, conn, last, lastLobby, lastState, leaks, MemoryStore, SEED, Table, type Conn } from './room-harness.js';

/** A Room with a Host and two friends in the Lobby. */
function lobby(): { t: Table; ada: Conn; ben: Conn; cy: Conn } {
  const t = new Table();
  const ada = t.create('Ada');
  const ben = t.join('Ben');
  const cy = t.join('Cy');
  return { t, ada, ben, cy };
}

describe('Room: create', () => {
  it('makes the creator the Host, in the first Seat, Ready, with the first colour', () => {
    const t = new Table();
    const ada = t.create('Ada');
    const l = last(ada) as LobbyState;
    expect(l).toMatchObject({ type: 'lobby', code: CODE, you: 'g1', host: 'g1', maxSeats: 4, minPlayers: 2 });
    expect(l.seats).toEqual([{ id: 'g1', name: 'Ada', color: PLAYER_COLORS[0], ready: true, connected: true }]);
    expect(t.room.status).toBe('lobby');
  });

  it('refuses a bad name and a Room code that exists already', () => {
    const t = new Table();
    expect(t.room.create(CODE, { name: '   ' })).toEqual({ error: 'badName' });
    expect(t.room.create(CODE, null)).toEqual({ error: 'badName' });
    expect(t.room.exists).toBe(false);
    t.create('Ada');
    expect(t.room.create(CODE, { name: 'Eve' })).toEqual({ error: 'roomExists' });
  });

  it('gives Room codes of 6 easy characters, and reads them in any case', () => {
    const codes = Array.from({ length: 300 }, newRoomCode);
    for (const c of codes) {
      expect(c).toMatch(/^[A-Z2-9]{6}$/);
      expect(c).not.toMatch(/[01OIL]/);
      expect(parseRoomCode(c.toLowerCase())).toBe(c);
    }
    expect(new Set(codes).size).toBeGreaterThan(290);
    expect(parseRoomCode('ABCDE0')).toBeNull();
    expect(parseRoomCode('ABCDEFG')).toBeNull();
  });

  it('cleans names: one space for white space, no control characters, 1 to 20 characters', () => {
    expect(cleanName('  Ada \t Lovelace\n')).toBe('Ada Lovelace');
    expect(cleanName('A‮da\u0007')).toBe('Ada');
    expect(cleanName('x'.repeat(NAME_MAX))).toBe('x'.repeat(NAME_MAX));
    expect(cleanName('x'.repeat(NAME_MAX + 1))).toBeNull();
    expect(cleanName('🚂🚂')).toBe('🚂🚂');
    expect(cleanName('')).toBeNull();
    expect(cleanName(42)).toBeNull();
  });

  it('keeps the page and the server on the same limits and colours', () => {
    expect(PAGE_NAME_MAX).toBe(NAME_MAX);
    expect(ROOM_CODE_LENGTH).toBe(CODE_LENGTH);
    for (const c of PLAYER_COLORS) expect(COLOR_NAMES[c]).toBeTruthy();
    const code = newRoomCode();
    expect(codeFromPath(`/r/${code.toLowerCase()}`)).toBe(code);
    expect(codeFromPath('/r/ABC')).toBeNull();
  });
});

describe('Room: join by the Join link', () => {
  it('shows the Lobby to a person who has not joined, and gives each joiner their own token', () => {
    const t = new Table();
    const ada = t.create('Ada');
    const ben = t.connect('Ben');
    t.say(ben, { type: 'hello' });
    expect(last(ben)).toMatchObject({ type: 'lobby', you: null });
    expect(lastLobby(ben)!.seats.map((s) => s.name)).toEqual(['Ada']);
    t.say(ben, { type: 'join', name: 'Ben' });
    expect(ben.inbox.filter((m) => m.type === 'welcome')).toEqual([{ type: 'welcome', you: 'g2', token: expect.stringMatching(/^[0-9a-f]{32}$/) }]);
    expect(ada.inbox.some((m) => m.type === 'welcome')).toBe(false);
    for (const c of [ada, ben]) {
      expect(lastLobby(c)!.seats.map((s) => [s.name, s.color, s.ready, s.connected])).toEqual([
        ['Ada', PLAYER_COLORS[0], true, true], ['Ben', PLAYER_COLORS[1], false, true],
      ]);
    }
    expect(lastLobby(ben)!.you).toBe('g2');
    expect(lastLobby(ada)!.you).toBe('g1');
  });

  it('holds 4 Seats at most, and refuses a second join and a bad name', () => {
    const t = new Table();
    const ada = t.create('Ada');
    const ben = t.join('Ben');
    t.say(ben, { type: 'join', name: 'Ben again' });
    expect(last(ben)).toEqual({ type: 'lobbyError', code: 'alreadyJoined' });
    const bad = t.connect('Bad');
    t.say(bad, { type: 'hello' });
    t.say(bad, { type: 'join', name: 'x'.repeat(21) });
    expect(last(bad)).toEqual({ type: 'lobbyError', code: 'badName' });
    t.join('Cy');
    t.join('Di');
    const eve = t.join('Eve');
    expect(last(eve)).toEqual({ type: 'lobbyError', code: 'roomFull' });
    expect(eve.guest).toBeNull();
    expect(lastLobby(ada)!.seats).toHaveLength(MAX_SEATS);
    expect(new Set(lastLobby(ada)!.seats.map((s) => s.color)).size).toBe(MAX_SEATS);
  });

  it('lets a Guest change their name; the others see it', () => {
    const { t, ada, ben } = lobby();
    t.say(ben, { type: 'name', name: '  Benny ' });
    expect(lastLobby(ada)!.seats[1]!.name).toBe('Benny');
    t.say(ben, { type: 'name', name: '' });
    expect(last(ben)).toEqual({ type: 'lobbyError', code: 'badName' });
  });
});

describe('Room: colours', () => {
  it('refuses a colour another Guest has, and a colour not on the list; a free colour works', () => {
    const { t, ada, ben } = lobby();
    const writes = (t.store as MemoryStore).writes;
    t.say(ben, { type: 'color', color: PLAYER_COLORS[0]! });
    expect(last(ben)).toEqual({ type: 'lobbyError', code: 'colorTaken' });
    t.say(ben, { type: 'color', color: '#000000' });
    expect(last(ben)).toEqual({ type: 'lobbyError', code: 'badColor' });
    expect((t.store as MemoryStore).writes).toBe(writes);
    t.say(ben, { type: 'color', color: PLAYER_COLORS[4]! });
    expect(lastLobby(ada)!.seats[1]!.color).toBe(PLAYER_COLORS[4]);
    // Ben's old colour is free now: the next Guest gets it.
    const di = t.join('Di');
    expect(lastLobby(di)!.seats[3]!.color).toBe(PLAYER_COLORS[1]);
  });
});

describe('Room: Ready and start', () => {
  it('starts only for the Host, with 2 to 4 Guests, all Ready', () => {
    const t = new Table();
    const ada = t.create('Ada');
    t.say(ada, { type: 'start' });
    expect(last(ada)).toEqual({ type: 'lobbyError', code: 'tooFewPlayers' });
    const ben = t.join('Ben');
    t.say(ada, { type: 'start' });
    expect(last(ada)).toEqual({ type: 'lobbyError', code: 'notReady' });
    t.say(ben, { type: 'ready', ready: true });
    expect(lastLobby(ada)!.seats[1]!.ready).toBe(true);
    t.say(ben, { type: 'start' });
    expect(last(ben)).toEqual({ type: 'lobbyError', code: 'notHost' });
    t.say(ben, { type: 'ready', ready: false });
    t.say(ada, { type: 'start' });
    expect(last(ada)).toEqual({ type: 'lobbyError', code: 'notReady' });
    // The Host is always Ready.
    t.say(ada, { type: 'ready', ready: false });
    expect(lastLobby(ada)!.seats[0]!.ready).toBe(true);
    t.say(ben, { type: 'ready', ready: true });
    t.say(ada, { type: 'start' });
    expect(t.room.status).toBe('playing');
  });

  it('gives Players in Seat order with each Guest name and colour, and each Guest only their own Player view', () => {
    const { t, ada, ben, cy } = lobby();
    t.say(cy, { type: 'color', color: PLAYER_COLORS[3]! });
    t.startGame(ada);
    for (const [c, p] of [[ada, 'p1'], [ben, 'p2'], [cy, 'p3']] as const) {
      const s = last(c) as SeatState;
      expect(s.type).toBe('state');
      expect(s.you).toBe(p);
      expect(s.view.me.id).toBe(p);
    }
    expect((last(ada) as SeatState).seats.map((s) => [s.name, s.color, s.connected])).toEqual([
      ['Ada', PLAYER_COLORS[0], true], ['Ben', PLAYER_COLORS[1], true], ['Cy', PLAYER_COLORS[3], true],
    ]);
    // No Lobby change while a Game runs.
    t.say(ben, { type: 'ready', ready: false });
    expect(last(ben)).toEqual({ type: 'lobbyError', code: 'wrongStatus' });
    t.say(ben, { type: 'color', color: PLAYER_COLORS[4]! });
    expect(last(ben)).toEqual({ type: 'lobbyError', code: 'wrongStatus' });
  });

  it('closes the Connection of a person who only watched the Lobby when the Game starts', () => {
    const { t, ada } = lobby();
    const watcher = t.connect('Watcher');
    t.say(watcher, { type: 'hello' });
    t.startGame(ada);
    expect(last(watcher)).toEqual({ type: 'gone', reason: 'playing' });
    expect(watcher.closed).toBe(true);
    expect(watcher.inbox.some((m) => m.type === 'state')).toBe(false);
  });
});

describe('Room: the Game', () => {
  it('sends each Player only their own hand and Destination tickets, through a whole Game', () => {
    const { t, ada } = lobby();
    t.startGame(ada);
    t.playToEnd();
    expect(t.room.status).toBe('ended');
    const players = t.room.current!.game!.host.state.players;
    for (const c of t.seated()) {
      expect(c.inbox.some((m) => m.type === 'error' || m.type === 'lobbyError')).toBe(false);
      const states = c.inbox.filter((m): m is SeatState => m.type === 'state');
      for (const m of states) {
        expect(leaks(m), `leak to ${c.name}`).toEqual([]);
        expect(m.you).toBe(states[0]!.you);
      }
      const text = states.filter((m) => !m.final).map((m) => JSON.stringify(m)).join('\n');
      for (const o of players.filter((p) => p.id !== states[0]!.you)) for (const id of o.tickets) expect(text).not.toContain(`"${id}"`);
      expect(text).not.toContain('"rng"');
      expect(lastState(c)!.final).toHaveLength(3);
    }
  });

  it('returns a Rule error only to the sender of a wrong-Turn Action, and changes nothing', () => {
    const { t, ada, ben, cy } = lobby();
    t.startGame(ada);
    for (const c of [ada, ben, cy]) t.act(c, { type: 'keepTickets', ticketIds: lastState(c)!.view.me.pendingTickets });
    const current = lastState(ada)!.view.currentPlayer;
    const other = [ada, ben, cy].find((c) => lastState(c)!.you !== current)!;
    const before = JSON.stringify(t.room.current!.game!.host.state);
    const counts = new Map([ada, ben, cy].map((c) => [c, c.inbox.length]));
    t.act(other, { type: 'drawDeck' });
    expect(other.inbox.slice(counts.get(other))).toEqual([{ type: 'error', code: 'notYourTurn' }]);
    for (const c of [ada, ben, cy]) if (c !== other) expect(c.inbox.length).toBe(counts.get(c));
    expect(JSON.stringify(t.room.current!.game!.host.state)).toBe(before);
  });

  it('ignores malformed and oversized messages, refuses a bad Action shape, and refuses Actions in the Lobby', () => {
    const { t, ada, ben } = lobby();
    const before = ada.inbox.length;
    t.say(ada, '{not json');
    t.say(ada, 'ping');
    t.say(ada, 'null');
    t.say(ada, JSON.stringify({ type: 'name', name: 'x'.repeat(20_000) }));
    expect(ada.inbox.length).toBe(before);
    t.act(ada, { type: 'drawDeck' });
    expect(last(ada)).toEqual({ type: 'error', code: 'noSeat' });
    t.say(ada, { type: 'fly' } as never);
    expect(last(ada)).toEqual({ type: 'error', code: 'badMessage' });
    t.startGame(ada);
    const n = ben.inbox.length;
    t.say(ada, JSON.stringify({ type: 'act', action: { type: 'claimRoute', routeId: 'r1', cards: { gold: 3 } } }));
    expect(last(ada)).toEqual({ type: 'error', code: 'badMessage' });
    expect(ben.inbox.length).toBe(n);
  });
});

describe('Room: the Seed and the Turn count (#57)', () => {
  it('hides the Seed from the Lobby and the Game until the end, then shows it with the Final scores', () => {
    const { t, ada } = lobby();
    t.startGame(ada);
    t.playToEnd();
    for (const c of t.seated()) {
      const early = c.inbox.filter((m) => !(m.type === 'state' && m.final));
      expect(early.map((m) => JSON.stringify(m)).join('\n')).not.toContain(String(SEED));
      expect(early.some((m) => m.type === 'state' && 'seed' in m)).toBe(false);
      expect(lastState(c)!.seed).toBe(SEED);
    }
    // The stored record keeps the Seed, so the Game replays after a restart.
    expect(JSON.parse((t.store as MemoryStore).text!).game.config.seed).toBe(SEED);
  });

  it('chooses each Seed on the server with crypto, and ignores a Seed the page sends', () => {
    const seeds: number[] = [];
    for (let i = 0; i < 2; i++) {
      const t = new Table(new MemoryStore(), null);
      const ada = t.create('Ada');
      const ben = t.join('Ben');
      t.say(ben, JSON.stringify({ type: 'ready', ready: true, seed: 5 }));
      t.say(ada, JSON.stringify({ type: 'start', seed: 5 }));
      const seed = t.room.current!.record.game!.config.seed;
      expect(Number.isSafeInteger(seed) && seed >= 0 && seed < 2 ** 32).toBe(true);
      seeds.push(seed);
    }
    // Two 32-bit draws from crypto.getRandomValues match with chance 2^-32.
    expect(seeds[0]).not.toBe(seeds[1]);
  });

  it('counts Turns the way the Host does: a skipped Turn is a Turn', () => {
    const { t, ada, ben, cy } = lobby();
    t.startGame(ada);
    for (const c of [ada, ben, cy]) t.act(c, { type: 'keepTickets', ticketIds: lastState(c)!.view.me.pendingTickets });
    const host = t.room.current!.game!.host;
    expect(host.state.phase).toBe('playing');
    expect(lastState(ada)!.turns).toBe(0);
    // A bare table: one red card in the Market, nothing else to draw. Only the current Player holds cards.
    const me = host.state.players[host.state.current]!.id;
    const none = Object.fromEntries(Object.keys(host.state.players[0]!.hand).map((c) => [c, 0]));
    host.state = {
      ...host.state, deck: [], discard: [], market: ['red'], ticketPile: [],
      players: host.state.players.map((p) => ({ ...p, hand: { ...p.hand, ...none, ...(p.id === me ? { red: 2 } : {}) } })),
    };
    const current = [ada, ben, cy].find((c) => lastState(c)!.you === me)!;
    t.act(current, { type: 'drawMarket', index: 0 });
    // The Player's own Turn, and the two Turns of the Players who could not act.
    expect(lastState(current)!.turns).toBe(3);
  });

  it('writes rules version 2 into new Game records, still replays version 1, and refuses an unknown one', () => {
    const { t, ada, ben, cy } = lobby();
    t.startGame(ada);
    for (const c of [ada, ben, cy]) t.act(c, { type: 'keepTickets', ticketIds: lastState(c)!.view.me.pendingTickets });
    const record = (JSON.parse((t.store as MemoryStore).text!) as RoomRecord).game!;
    expect(record.rulesVersion).toBe(2);
    expect(replay({ ...record, rulesVersion: 1 }).host.state.players).toEqual(t.room.current!.game!.host.state.players);
    expect(() => replay({ ...record, rulesVersion: 3 }))
      .toThrow(`Game ${record.id} has rules version 3; this engine replays rules versions 1, 2`);
  });
});

describe('Room: Reconnect by Guest token', () => {
  it('brings a Guest back to the same Seat in the Lobby, and an unknown token to the join screen', () => {
    const { t, ada, ben } = lobby();
    t.drop(ben);
    expect(lastLobby(ada)!.seats[1]).toMatchObject({ name: 'Ben', connected: false });
    const again = t.connect('Ben');
    t.say(again, { type: 'hello', token: t.token('Ben') });
    expect(lastLobby(again)!.you).toBe('g2');
    expect(lastLobby(ada)!.seats[1]!.connected).toBe(true);
    const wrong = t.connect('Wrong');
    t.say(wrong, { type: 'hello', token: '0'.repeat(32) });
    expect(lastLobby(wrong)!.you).toBeNull();
  });

  it('brings a Player back to the same Seat and the same view mid-game', () => {
    const { t, ada, ben } = lobby();
    t.startGame(ada);
    for (let n = 0; n < 40; n++) t.step(n);
    const view = lastState(ben)!.view;
    t.drop(ben);
    expect(lastState(ada)!.seats[1]!.connected).toBe(false);
    const again = t.connect('Ben');
    t.say(again, { type: 'hello', token: t.token('Ben') });
    expect(lastState(again)!.you).toBe('p2');
    expect(lastState(again)!.view).toEqual(view);
    expect(lastState(ada)!.seats[1]!.connected).toBe(true);
  });

  it('tells a stranger after the start that a Game is in progress, and lets nobody new join', () => {
    const { t, ada } = lobby();
    t.startGame(ada);
    for (const token of [undefined, '0'.repeat(32), 'nonsense']) {
      const stranger = t.connect('Stranger');
      t.say(stranger, { type: 'hello', ...(token ? { token } : {}) });
      expect(stranger.inbox).toEqual([{ type: 'gone', reason: 'playing' }]);
      expect(stranger.closed).toBe(true);
    }
    // A page that skips hello gets nothing.
    const sneaky = t.connect('Sneaky');
    t.say(sneaky, { type: 'join', name: 'Sneaky' });
    expect(last(sneaky)).toEqual({ type: 'error', code: 'badMessage' });
    expect(t.room.current!.record.guests).toHaveLength(3);
  });

  it('sends nothing to a Connection before its hello, so a returning Guest keeps their Seat', () => {
    const { t, ada, ben } = lobby();
    t.drop(ben);
    // Ben's page reopens. Before his hello arrives, Ada changes her colour, then starts the Game.
    const back = t.connect('Ben');
    t.say(ada, { type: 'color', color: PLAYER_COLORS[4]! });
    expect(back.inbox).toEqual([]);
    t.say(t.open.find((c) => c.name === 'Cy')!, { type: 'ready', ready: true });
    t.drop(t.open.find((c) => c.name === 'Cy')!);
    t.say(ada, { type: 'remove', seat: 'g3' });
    t.say(back, { type: 'hello', token: t.token('Ben') });
    t.say(back, { type: 'ready', ready: true });
    t.say(ada, { type: 'start' });
    expect(back.closed).toBe(false);
    expect(lastState(back)!.you).toBe('p2');
  });

  it('answers a Room code with no Room: gone, and stores nothing', () => {
    const store = new MemoryStore();
    const t = new Table(store);
    const c = t.connect('Lost');
    t.say(c, { type: 'hello' });
    expect(c.inbox).toEqual([{ type: 'gone', reason: 'noRoom' }]);
    expect(c.closed).toBe(true);
    expect(store.writes).toBe(0);
  });
});

describe('Room: Play again', () => {
  it('brings the same Guests back to the Lobby of the same Room after the end, and starts a new Game', () => {
    const { t, ada, ben, cy } = lobby();
    t.startGame(ada);
    t.act(ben, { type: 'keepTickets', ticketIds: lastState(ben)!.view.me.pendingTickets });
    t.say(ben, { type: 'again' });
    expect(last(ben)).toEqual({ type: 'lobbyError', code: 'wrongStatus' });
    t.playToEnd();
    expect(t.room.status).toBe('ended');
    // Ben chooses Play again: the Room goes back to the Lobby, and everybody gets it.
    t.say(ben, { type: 'again' });
    expect(t.room.status).toBe('lobby');
    for (const c of [ada, ben, cy]) {
      const l = last(c) as LobbyState;
      expect(l.type).toBe('lobby');
      expect(l.seats.map((s) => [s.name, s.ready])).toEqual([['Ada', true], ['Ben', false], ['Cy', false]]);
    }
    // A second Play again only answers with the Lobby.
    const n = ada.inbox.length;
    t.say(cy, { type: 'again' });
    expect(ada.inbox.length).toBe(n);
    expect(last(cy)).toMatchObject({ type: 'lobby', you: 'g3' });
    // The Lobby is open again: a new friend can join, then a new Game starts.
    t.join('Di');
    t.startGame(ada);
    expect(t.room.status).toBe('playing');
    expect(t.room.current!.record.game!.id).toBe(`${CODE}-2`);
    expect(lastState(ada)!.seats).toHaveLength(4);
    expect(lastState(ada)!.turns).toBe(0);
  });
});

describe('Room: remove and leave', () => {
  it('lets the Host remove a Seat before the start; the token stops working', () => {
    const { t, ada, ben, cy } = lobby();
    t.say(ben, { type: 'remove', seat: 'g3' });
    expect(last(ben)).toEqual({ type: 'lobbyError', code: 'notHost' });
    t.say(ada, { type: 'remove', seat: 'g1' });
    expect(last(ada)).toEqual({ type: 'lobbyError', code: 'noSuchSeat' });
    t.say(ada, { type: 'remove', seat: 'g3' });
    expect(last(cy)).toEqual({ type: 'gone', reason: 'removed' });
    expect(cy.closed).toBe(true);
    expect(lastLobby(ada)!.seats.map((s) => s.name)).toEqual(['Ada', 'Ben']);
    const back = t.connect('Cy');
    t.say(back, { type: 'hello', token: t.token('Cy') });
    expect(lastLobby(back)!.you).toBeNull();
  });

  it('lets a Guest leave, but not the Host', () => {
    const { t, ada, ben } = lobby();
    t.say(ada, { type: 'leave' });
    expect(last(ada)).toEqual({ type: 'lobbyError', code: 'hostCannotLeave' });
    t.say(ben, { type: 'leave' });
    expect(last(ben)).toEqual({ type: 'gone', reason: 'left' });
    expect(lastLobby(ada)!.seats.map((s) => s.name)).toEqual(['Ada', 'Cy']);
  });
});

describe('Room: Guest tokens stay secret', () => {
  it('never sends a Guest token to anybody but its own Guest, through Lobby, Game, Reconnect, and Play again', () => {
    const { t, ada, ben, cy } = lobby();
    const watcher = t.connect('Watcher');
    t.say(watcher, { type: 'hello' });
    t.say(cy, { type: 'color', color: PLAYER_COLORS[2]! });
    t.startGame(ada);
    t.playToEnd((n) => {
      if (n === 30) {
        t.drop(cy);
        const back = t.connect('Cy');
        t.say(back, { type: 'hello', token: t.token('Cy') });
      }
    });
    t.say(ada, { type: 'again' });
    t.join('Di');
    expect(t.tokens.size).toBe(4);
    for (const c of t.all) {
      const own = t.tokens.get(c.name);
      const text = c.raw.join('\n');
      for (const [name, token] of t.tokens) {
        if (name !== c.name) expect(text, `${name}'s token in ${c.name}'s messages`).not.toContain(token);
      }
      // A Guest gets their own token once, in `welcome`, and never again.
      const welcomes = c.inbox.filter((m) => m.type === 'welcome');
      expect(welcomes.length).toBeLessThanOrEqual(1);
      if (own) expect(c.raw.filter((r) => r.includes(own)).length).toBe(welcomes.length);
      for (const m of c.inbox) if (m.type !== 'welcome') expect(JSON.stringify(m)).not.toContain('"token"');
    }
    expect(ben.inbox.some((m) => m.type === 'welcome')).toBe(true);
  });
});

describe('Rooms on the Node server', () => {
  function files(): { saved: Map<string, string>; options: ConstructorParameters<typeof Rooms>[0] } {
    const saved = new Map<string, string>();
    return {
      saved,
      options: {
        save: (r: RoomRecord) => saved.set(r.code, JSON.stringify(r)),
        load: (code: string) => (saved.has(code) ? JSON.parse(saved.get(code)!) as RoomRecord : null),
        seed: () => 5,
      },
    };
  }

  function openAs(rooms: Rooms, code: string, name: string): NodeConnection & { inbox: ServerMessage[] } {
    const c = conn(name);
    const nc = rooms.open(code, c.send, c.close);
    if (!nc) throw new Error('no such Room');
    return Object.assign(nc, { inbox: c.inbox });
  }

  it('restores a Room from its record after a restart: the same Game, the same Seats by token', () => {
    const { saved, options } = files();
    const rooms = new Rooms(options);
    const created = rooms.create({ name: 'Ada' });
    if ('error' in created) throw new Error(created.error);
    const ada = openAs(rooms, created.code, 'Ada');
    rooms.receive(ada, JSON.stringify({ type: 'hello', token: created.token }));
    const ben = openAs(rooms, created.code, 'Ben');
    rooms.receive(ben, JSON.stringify({ type: 'hello' }));
    rooms.receive(ben, JSON.stringify({ type: 'join', name: 'Ben' }));
    const benToken = (ben.inbox.find((m) => m.type === 'welcome') as { token: string }).token;
    rooms.receive(ben, JSON.stringify({ type: 'ready', ready: true }));
    rooms.receive(ada, JSON.stringify({ type: 'start' }));
    const pending = (ben.inbox.at(-1) as SeatState).view.me.pendingTickets;
    rooms.receive(ben, JSON.stringify({ type: 'act', action: { type: 'keepTickets', ticketIds: pending } }));
    const view = (ben.inbox.at(-1) as SeatState).view;

    const restarted = new Rooms(options);
    expect(restarted.size).toBe(0);
    const back = openAs(restarted, created.code, 'Ben');
    restarted.receive(back, JSON.stringify({ type: 'hello', token: benToken }));
    expect((back.inbox.at(-1) as SeatState).view).toEqual(view);
    expect(JSON.parse(saved.get(created.code)!).game.actions).toHaveLength(1);
    expect(restarted.open('ZZZZZZ', () => {}, () => {})).toBeNull();
  });

  it('holds at most the cap of Rooms in memory; a Room nobody is connected to makes space and comes back from its record', () => {
    const { options } = files();
    const rooms = new Rooms({ ...options, maxRooms: 2 });
    const a = rooms.create({ name: 'A' });
    const b = rooms.create({ name: 'B' });
    if ('error' in a || 'error' in b) throw new Error('create failed');
    const ca = openAs(rooms, a.code, 'A');
    const cb = openAs(rooms, b.code, 'B');
    expect(rooms.create({ name: 'C' })).toEqual({ error: 'tooManyRooms' });
    rooms.closed(cb);
    const c = rooms.create({ name: 'C' });
    expect('error' in c).toBe(false);
    expect(rooms.size).toBe(2);
    // Room B left memory. Its Host comes back by its Join link once there is space.
    rooms.closed(ca);
    const back = openAs(rooms, b.code, 'B');
    rooms.receive(back, JSON.stringify({ type: 'hello', token: b.token }));
    expect((back.inbox.at(-1) as LobbyState).you).toBe('g1');
    expect(rooms.size).toBe(2);
  });
});
