import { describe, expect, it } from 'vitest';
import type { Action, GameConfig, GameEvent, GameMap, PlayerId } from '@rallare/engine';
import {
  GUESTS_MAX,
  PROTOCOL_VERSION,
  type ClientMessage,
  type GuestId,
  type HelloMessage,
  type RoomCode,
  type RoomInfo,
  type SeatIndex,
  type ServerMessage,
  type Update,
} from '../src/protocol.js';
import { Room, newRoomState, type Outgoing, type RoomDeps } from '../src/room.js';
import type { Rules } from '../src/rules.js';
import { parseRoomCode } from '../src/room-code.js';
import { STUB_RULES_VERSION, stubMap, stubRules } from '../src/stub-rules.js';

// ---- Fixtures ----

/** A Room code, made the only way the server makes one: through parseRoomCode. */
function roomCode(text: string): RoomCode {
  const code = parseRoomCode(text);
  if (!code) throw new Error(`${text} is not a Room code.`);
  return code;
}

/** A deep copy of a Room's stored state, which is plain JSON. */
function snapshot<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Deterministic deps: ids p1, p2…; tokens that never contain each other; seeds 1, 2…. */
function testDeps(overrides: Partial<RoomDeps> = {}): RoomDeps {
  let ids = 0;
  let tokens = 0;
  let seeds = 0;
  return {
    rules: stubRules,
    newGuestId: () => `p${++ids}`,
    newToken: () => `<token-${++tokens}>`,
    newSeed: () => ++seeds,
    ...overrides,
  };
}

const drawDeck: Action = { type: 'drawDeck' };

/**
 * A Room plus the messages each Guest would have received: their `to:'guest'`
 * messages, and the `to:'sender'` messages from their own requests.
 */
class Table {
  readonly room: Room;
  readonly inbox = new Map<GuestId, ServerMessage[]>();

  constructor(overrides: Partial<RoomDeps> = {}, map: GameMap = stubMap) {
    this.room = new Room(newRoomState(roomCode('KXMRT'), map), testDeps(overrides));
  }

  hello(name: string, token?: string, ref?: string): { guestId: GuestId | null; out: Outgoing[] } {
    const message: HelloMessage = { type: 'hello', name };
    if (token !== undefined) message.token = token;
    if (ref !== undefined) message.ref = ref;
    const result = this.room.hello(message);
    this.deliver(result.guestId, result.out);
    return result;
  }

  /** Says hello as a new Guest and returns their id. */
  join(name: string): GuestId {
    const { guestId } = this.hello(name);
    if (!guestId) throw new Error(`${name} could not join.`);
    return guestId;
  }

  send(guestId: GuestId, message: ClientMessage): Outgoing[] {
    const out = this.room.receive(guestId, message);
    this.deliver(guestId, out);
    return out;
  }

  disconnect(guestId: GuestId): Outgoing[] {
    const out = this.room.disconnect(guestId);
    this.deliver(guestId, out);
    return out;
  }

  sit(guestId: GuestId, seat: SeatIndex): Outgoing[] {
    return this.send(guestId, { type: 'sit', seat });
  }

  act(guestId: GuestId, action: Action = drawDeck): Outgoing[] {
    return this.send(guestId, { type: 'action', action });
  }

  tokenOf(guestId: GuestId): string {
    const guest = this.room.roomState.guests.find((other) => other.id === guestId);
    if (!guest) throw new Error(`No Guest ${guestId}.`);
    return guest.token;
  }

  received(guestId: GuestId): ServerMessage[] {
    return this.inbox.get(guestId) ?? [];
  }

  /** The Guest whose Turn it is, from what the Room published: a Player view and the Seats in RoomInfo. */
  actor(): GuestId {
    const { seats } = this.room.info();
    const views = seats.flatMap((seat) => (seat.guestId ? updatesIn(this.received(seat.guestId)).flatMap((u) => u.view ?? []) : []));
    const currentPlayer = views.at(-1)?.currentPlayer;
    const guestId = seats.find((seat) => seat.playerId === currentPlayer)?.guestId;
    if (!guestId) throw new Error('Nobody has the Turn.');
    return guestId;
  }

  /**
   * Lets whoever has the Turn draw until the Game ends. `beforeTurn` runs
   * before each Turn with the Turn number and the Guest who will act.
   * Returns the number of Turns.
   */
  playToEnd(beforeTurn: (turn: number, actor: GuestId) => void = () => {}): number {
    let turns = 0;
    while (this.room.status === 'playing' && turns < 100) {
      const actor = this.actor();
      beforeTurn(turns, actor);
      this.act(actor);
      turns++;
    }
    expect(this.room.status).toBe('ended');
    return turns;
  }

  private deliver(sender: GuestId | null, out: Outgoing[]): void {
    for (const o of out) {
      const to = o.to === 'sender' ? sender : o.guestId;
      if (to === null) continue;
      this.inbox.set(to, [...this.received(to), o.message]);
    }
  }
}

/** Ada (Seat 0) and Bo (Seat 1) before the Game starts. Ada is Host. */
function adaAndBoSeated(overrides: Partial<RoomDeps> = {}) {
  const table = new Table(overrides);
  const ada = table.join('Ada');
  const bo = table.join('Bo');
  table.sit(ada, 0);
  table.sit(bo, 1);
  return { table, ada, bo };
}

/** Ada and Bo seated, Game started. Ada (s0) takes the first Turn. */
function adaAndBoPlaying(overrides: Partial<RoomDeps> = {}) {
  const setup = adaAndBoSeated(overrides);
  setup.table.send(setup.ada, { type: 'start' });
  return setup;
}

/** The stub Rules with a Deck of two Train cards: the Game ends after one Turn each. */
const twoTurnRules: Rules = {
  ...stubRules,
  setup: (config) => {
    const game = stubRules.setup(config);
    return { ...game, deck: game.deck.slice(0, 2) };
  },
};

/** The stub Rules, but `score` throws. */
const brokenScore: Rules = {
  ...stubRules,
  score: () => {
    throw new Error('score exploded');
  },
};

/** A Room whose two-Turn Game has ended, loaded again with `rules`, with Ada and Bo connected. */
function endedRoom(rules: Rules) {
  const { table, ada, bo } = adaAndBoPlaying({ rules: twoTurnRules });
  table.playToEnd();
  return { room: new Room(snapshot(table.room.roomState), testDeps({ rules }), [ada, bo]), ada, bo };
}

const types = (out: Outgoing[]) => out.map((o) => o.message.type);
const updateOf = (o: Outgoing): Update | null => (o.message.type === 'update' ? o.message : null);
const recipients = (out: Outgoing[]) => out.map((o) => (o.to === 'guest' ? o.guestId : 'sender'));
const updatesIn = (messages: ServerMessage[]) => messages.flatMap((m) => (m.type === 'update' ? [m] : []));
const roomStatuses = (out: Outgoing[]) => out.flatMap((o) => (o.message.type === 'room' ? [o.message.room.status] : []));
/** Every RoomInfo a Guest received, from `welcome` and `room` messages, in order. */
const roomSnapshots = (messages: ServerMessage[]): RoomInfo[] =>
  messages.flatMap((m) => (m.type === 'room' || m.type === 'welcome' ? [m.room] : []));

/** `rule` is the Rule error code that an illegalAction error must carry. */
function expectOnlyError(out: Outgoing[], code: string, ref?: string, rule?: string): void {
  const message: Record<string, unknown> = { type: 'error', code, message: expect.any(String) };
  if (ref !== undefined) message.ref = ref;
  if (rule !== undefined) message.rule = rule;
  expect(out).toEqual([{ to: 'sender', message }]);
}

// ---- hello ----

describe('hello', () => {
  it('gives a new Guest a welcome with their id, Guest token, protocol version, and the Map', () => {
    const table = new Table();
    const { guestId, out } = table.hello('Ada');
    expect(guestId).toBe('p1');
    expect(out[0]).toEqual({
      to: 'sender',
      message: { type: 'welcome', protocol: PROTOCOL_VERSION, guestId: 'p1', token: '<token-1>', room: table.room.info(), map: stubMap },
    });
    expect(PROTOCOL_VERSION).toBe(1);
    expect(out.slice(1)).toEqual([{ to: 'guest', guestId: 'p1', message: { type: 'room', room: table.room.info() } }]);
  });

  it('makes the first connected Guest Host', () => {
    const table = new Table();
    const ada = table.join('Ada');
    table.join('Bo');
    expect(table.room.info().hostId).toBe(ada);
  });

  it('tells everybody in the Room that somebody joined', () => {
    const table = new Table();
    const ada = table.join('Ada');
    const { out } = table.hello('Bo');
    expect(recipients(out.filter((o) => o.message.type === 'room'))).toEqual([ada, 'p2']);
  });

  it('brings back the same Guest and Seat with a known Guest token, under the new name, before the start', () => {
    const table = new Table();
    const ada = table.join('Ada');
    table.sit(ada, 2);
    table.disconnect(ada);
    const { guestId, out } = table.hello('Ada L', table.tokenOf(ada));
    expect(guestId).toBe(ada);
    expect(out[0]?.message).toMatchObject({ type: 'welcome', guestId: ada, token: table.tokenOf(ada) });
    expect(table.room.roomState.guests).toEqual([{ id: ada, name: 'Ada L', token: '<token-1>', seat: 2 }]);
    expect(table.room.info().seats[2]?.guestId).toBe(ada);
    expect(table.room.info().guests).toEqual([{ id: ada, name: 'Ada L', connected: true, seat: 2 }]);
  });

  it('keeps the stored name on a Guest token hello after the start, as the Game holds it', () => {
    const { table, bo } = adaAndBoPlaying();
    table.disconnect(bo);
    const { guestId, out } = table.hello('Bobby', table.tokenOf(bo));
    expect(guestId).toBe(bo);
    expect(table.room.info().guests.find((guest) => guest.id === bo)?.name).toBe('Bo');
    expect(out.flatMap((o) => updateOf(o)?.view?.me.name ?? [])).toEqual(['Bo']);
  });

  it('ignores the name on a Guest token hello after the start, so a returning Player never gets badName', () => {
    const { table, bo } = adaAndBoPlaying();
    table.disconnect(bo);
    const { guestId, out } = table.hello('   ', table.tokenOf(bo));
    expect(guestId).toBe(bo);
    expect(types(out)[0]).toBe('welcome');
  });

  it('makes a new Guest for an unknown Guest token', () => {
    const table = new Table();
    table.join('Ada');
    expect(table.hello('Bo', 'not-a-token').guestId).toBe('p2');
    expect(table.room.roomState.guests.map((guest) => guest.name)).toEqual(['Ada', 'Bo']);
  });

  it.each([
    ['empty', ''],
    ['whitespace only', ' \t\n  '],
    ['control characters only', '\u0000\u0007\u001b'],
    ['format and bidi characters only', '​‍‮⁦﻿'],
    ['a variation selector only', '️'],
    ['bidi marks only', '‎‏؜'],
    ['25 characters', 'a'.repeat(25)],
    ['25 emoji', '🚂'.repeat(25)],
  ])('refuses a bad name (%s) and changes nothing', (_label, name) => {
    const table = new Table();
    const ada = table.join('Ada');
    const before = snapshot(table.room.roomState);
    const { guestId, out } = table.hello(name, undefined, 'r1');
    expect(guestId).toBeNull();
    expectOnlyError(out, 'badName', 'r1');
    expect(table.room.roomState).toEqual(before);
    expect(table.room.info().guests.map((guest) => guest.id)).toEqual([ada]);
  });

  it('refuses a bad name for a known Guest token before the start, and keeps the old name', () => {
    const table = new Table();
    const ada = table.join('Ada');
    const before = snapshot(table.room.roomState);
    expectOnlyError(table.hello('   ', table.tokenOf(ada)).out, 'badName');
    expect(table.room.roomState).toEqual(before);
  });

  it.each([
    ['trims and collapses spaces', '  Ada     Lovelace  ', 'Ada Lovelace'],
    ['turns a tab and a newline into a space', 'Ada\tLovelace\nKing', 'Ada Lovelace King'],
    ['joins the spaces left around a removed character', 'Ada \u0000 Bo', 'Ada Bo'],
    ['keeps zero-width joiners in a joined emoji', 'Ada 👩‍👩‍👧', 'Ada 👩‍👩‍👧'],
    ['keeps the zero-width non-joiner in a Persian name', 'می‌خواهم', 'می‌خواهم'],
    ['strips bidi controls', '‮Ada‬ ⁧Bo⁩', 'Ada Bo'],
    ['strips bidi marks', '‎Ada‏؜', 'Ada'],
    ['strips control characters', 'A\u0000da\u007f', 'Ada'],
    ['keeps 24 characters', 'a'.repeat(24), 'a'.repeat(24)],
    ['counts code points, so 24 emoji fit', '🚂'.repeat(24), '🚂'.repeat(24)],
    ['keeps letters from any script', 'Åsa Öberg 李', 'Åsa Öberg 李'],
  ])('cleans a name: %s', (_label, raw, clean) => {
    const table = new Table();
    expect(table.hello(raw).guestId).not.toBeNull();
    expect(table.room.info().guests[0]?.name).toBe(clean);
  });

  it(`refuses Guest ${GUESTS_MAX + 1} with roomFull and changes nothing`, () => {
    const table = new Table();
    for (let i = 0; i < GUESTS_MAX; i++) table.join(`P${i}`);
    const before = snapshot(table.room.roomState);
    const { guestId, out } = table.hello('Late', undefined, 'r9');
    expect(guestId).toBeNull();
    expectOnlyError(out, 'roomFull', 'r9');
    expect(table.room.roomState).toEqual(before);
  });

  it('lets a known seated Guest back into a full Room', () => {
    const table = new Table();
    const first = table.join('P0');
    table.sit(first, 0);
    for (let i = 1; i < GUESTS_MAX; i++) table.join(`P${i}`);
    table.disconnect(first);
    expect(table.hello('P0', table.tokenOf(first)).guestId).toBe(first);
  });

  it('sends a returning seated Guest an update with no events, their own Player view, and their legal Actions', () => {
    const { table, ada, bo } = adaAndBoPlaying();
    table.act(ada);
    table.disconnect(bo);
    const { out } = table.hello('Bo', table.tokenOf(bo));
    const updates = out.filter((o) => o.message.type === 'update');
    expect(recipients(updates)).toEqual(['sender']);
    expect(updateOf(updates[0]!)).toMatchObject({ events: [], view: { me: { id: 's1' } }, legal: [drawDeck] });
    expect(types(out)[0]).toBe('welcome');
  });

  it('sends a returning seated Guest their Player view after the Game ended', () => {
    const { table, ada } = adaAndBoPlaying({ rules: twoTurnRules });
    table.playToEnd();
    table.disconnect(ada);
    const updates = table.hello('Ada', table.tokenOf(ada)).out.flatMap((o) => updateOf(o) ?? []);
    expect(updates.map((u) => [u.view?.me.id, u.legal])).toEqual([['s0', []]]);
  });

  it('sends a Guest without a Seat who joins during a Game no update', () => {
    const { table } = adaAndBoPlaying();
    expect(types(table.hello('Cy').out)).toEqual(['welcome', 'room', 'room', 'room']);
  });
});

// ---- the Room's Map ----

describe("the Room's Map", () => {
  const ownMap: GameMap = { ...stubMap, id: 'own', name: 'Own' };

  it('is the Map stored with the Room, in welcome and in the Game setup, also after a reload', () => {
    const table = new Table({}, ownMap);
    const ada = table.join('Ada');
    const bo = table.join('Bo');
    table.sit(ada, 0);
    table.sit(bo, 1);
    table.send(ada, { type: 'start' });
    expect(table.received(ada)[0]).toMatchObject({ type: 'welcome', map: ownMap });
    expect(table.room.roomState.game?.record.config.map).toEqual(ownMap);
    const reloaded = new Room(snapshot(table.room.roomState), testDeps(), [ada]);
    expect(reloaded.hello({ type: 'hello', name: 'Bo', token: table.tokenOf(bo) }).out[0]?.message).toMatchObject({ type: 'welcome', map: ownMap });
  });
});

// ---- Host ----

describe('Host', () => {
  it('is the earliest-joined connected Guest, passes on when they leave, and comes back with them', () => {
    const { table, ada, bo } = adaAndBoSeated();
    const cy = table.join('Cy');
    expect(table.room.info().hostId).toBe(ada);
    table.disconnect(ada);
    expect(table.room.info().hostId).toBe(bo);
    table.disconnect(bo);
    expect(table.room.info().hostId).toBe(cy);
    table.hello('Ada', table.tokenOf(ada));
    expect(table.room.info().hostId).toBe(ada);
  });

  it('is null when nobody is connected', () => {
    const { table, ada, bo } = adaAndBoSeated();
    table.disconnect(ada);
    table.disconnect(bo);
    expect(table.room.info().hostId).toBeNull();
  });

  it('tells everybody when a seated Guest disconnects, and nothing on a second disconnect', () => {
    const { table, ada, bo } = adaAndBoSeated();
    const out = table.disconnect(bo);
    expect(recipients(out)).toEqual([ada, bo]);
    expect(out[0]?.message).toMatchObject({ type: 'room', room: { hostId: ada } });
    expect(table.disconnect(bo)).toEqual([]);
  });

  it('starts from the connected Guests given to the constructor', () => {
    const { table, bo } = adaAndBoSeated();
    const restored = new Room(snapshot(table.room.roomState), testDeps(), [bo]);
    expect(restored.info().hostId).toBe(bo);
    expect(restored.info().guests.map((guest) => guest.connected)).toEqual([false, true]);
  });
});

// ---- Seats ----

describe('Seats', () => {
  it('lets a Guest sit, and tells everybody', () => {
    const table = new Table();
    const ada = table.join('Ada');
    const bo = table.join('Bo');
    expect(recipients(table.sit(bo, 2))).toEqual([ada, bo]);
    expect(table.room.info().seats[2]?.guestId).toBe(bo);
    expect(table.room.info().guests[1]?.seat).toBe(2);
  });

  it('puts a seated Guest in the new Seat and frees the old one', () => {
    const table = new Table();
    const ada = table.join('Ada');
    table.sit(ada, 0);
    table.sit(ada, 3);
    expect(table.room.info().seats.map((seat) => seat.guestId)).toEqual([null, null, null, ada]);
    expect(table.room.info().guests[0]?.seat).toBe(3);
  });

  it('changes nothing when a Guest sits on their own Seat, and answers only them with the room', () => {
    const table = new Table();
    const ada = table.join('Ada');
    table.sit(ada, 1);
    const before = snapshot(table.room.roomState);
    expect(table.sit(ada, 1)).toEqual([{ to: 'sender', message: { type: 'room', room: table.room.info() } }]);
    expect(table.room.roomState).toEqual(before);
  });

  it('lets a seated Guest leave their Seat and stay in the Room', () => {
    const table = new Table();
    const ada = table.join('Ada');
    table.sit(ada, 1);
    expect(types(table.send(ada, { type: 'leaveSeat' }))).toEqual(['room']);
    expect(table.room.info().seats.map((seat) => seat.guestId)).toEqual([null, null, null, null]);
    expect(table.room.info().guests[0]?.seat).toBeNull();
  });

  it('frees a Seat with clearSeat when its Guest is not connected, and that Guest leaves the Room', () => {
    const { table, ada, bo } = adaAndBoSeated();
    const oldToken = table.tokenOf(bo);
    table.disconnect(bo);
    expect(recipients(table.send(ada, { type: 'clearSeat', seat: 1 }))).toEqual([ada]);
    expect(table.room.info().seats[1]?.guestId).toBeNull();
    expect(table.room.info().guests.map((guest) => guest.id)).toEqual([ada]);
    // The old Guest token no longer brings Bo back: it makes a new Guest.
    const { guestId } = table.hello('Bo', oldToken);
    expect(guestId).not.toBe(bo);
    expect(table.room.info().guests.find((guest) => guest.id === guestId)?.seat).toBeNull();
  });

  it.each<[string, ClientMessage]>([
    ['sit', { type: 'sit', seat: 2 }],
    ['sit on the own Seat', { type: 'sit', seat: 0 }],
    ['leaveSeat', { type: 'leaveSeat' }],
    ['clearSeat', { type: 'clearSeat', seat: 1 }],
  ])('changes Seats only before the Game starts: %s while playing and after the end gives wrongStatus', (_label, message) => {
    const { table, ada, bo } = adaAndBoPlaying({ rules: twoTurnRules });
    table.disconnect(bo);
    expectOnlyError(table.send(ada, message), 'wrongStatus');
    table.hello('Bo', table.tokenOf(bo));
    table.playToEnd();
    table.disconnect(bo);
    expectOnlyError(table.send(ada, message), 'wrongStatus');
  });
});

// ---- start ----

describe('start', () => {
  it('gives Players ids s0..s3 and colours in Seat order, whatever the order Guests sat in', () => {
    const table = new Table();
    const ada = table.join('Ada');
    const bo = table.join('Bo');
    table.sit(ada, 3);
    table.sit(bo, 1);
    table.send(ada, { type: 'start' });
    expect(table.room.roomState.game?.state.players.map((player) => [player.id, player.name, player.color])).toEqual([
      ['s1', 'Bo', 'blue'],
      ['s3', 'Ada', 'yellow'],
    ]);
    expect(table.room.info().seats.map((seat) => [seat.playerId, seat.color])).toEqual([
      ['s0', 'red'],
      ['s1', 'blue'],
      ['s2', 'green'],
      ['s3', 'yellow'],
    ]);
  });

  it('sends room (playing) to everybody first, then each seated Guest an update with their own view and legal Actions', () => {
    const { table, ada, bo } = adaAndBoSeated();
    table.join('Cy');
    const out = table.send(ada, { type: 'start' });
    expect(types(out)).toEqual(['room', 'room', 'room', 'update', 'update']);
    expect(roomStatuses(out)).toEqual(['playing', 'playing', 'playing']);
    const updates = out.filter((o) => o.message.type === 'update');
    expect(recipients(updates)).toEqual([ada, bo]);
    expect(updates.map(updateOf)).toMatchObject([
      { events: [], view: { me: { id: 's0' } }, legal: [drawDeck] },
      { events: [], view: { me: { id: 's1' } }, legal: [] },
    ]);
  });

  it('starts the Game with the Seed from deps, and records it', () => {
    const configs: GameConfig[] = [];
    const watching: Rules = { ...stubRules, setup: (config) => (configs.push(config), stubRules.setup(config)) };
    const { table } = adaAndBoPlaying({ rules: watching, newSeed: () => 424242 });
    expect(configs.map((config) => config.seed)).toEqual([424242]);
    expect(table.room.roomState.game?.record.config.seed).toBe(424242);
  });
});

// ---- Actions ----

describe('Actions', () => {
  it('sends one update to each Guest: Game events, plus their own view and legal Actions if seated', () => {
    const { table, ada, bo } = adaAndBoPlaying();
    const cy = table.join('Cy');
    const out = table.act(ada);
    expect(recipients(out)).toEqual([ada, bo, cy]);
    const [forAda, forBo, forCy] = out.map(updateOf);
    expect(forAda).toMatchObject({ events: [{ type: 'cardDrawn', player: 's0', card: 'hidden' }], view: { me: { id: 's0' } }, legal: [] });
    expect(forBo).toMatchObject({ events: [{ type: 'cardDrawn', player: 's0', card: 'hidden' }], view: { me: { id: 's1' } }, legal: [drawDeck] });
    expect(forCy).toEqual({ type: 'update', events: [{ type: 'cardDrawn', player: 's0', card: 'hidden', from: 'deck' }] });
    expect(table.actor()).toBe(bo);
  });

  it('refuses an illegal Action with illegalAction, the Rule error code, and its message', () => {
    const { table, bo } = adaAndBoPlaying();
    expect(table.act(bo)).toEqual([
      { to: 'sender', message: { type: 'error', code: 'illegalAction', message: 'not your Turn', rule: 'notYourTurn' } },
    ]);
  });

  it('runs a Game to the end, and the Room status becomes ended', () => {
    const { table } = adaAndBoPlaying();
    expect(table.playToEnd()).toBe(12);
    expect(table.room.info().status).toBe('ended');
    expect(table.room.roomState.game?.state.deck).toEqual([]);
  });

  it('waits for a seated Guest who is not connected: the other Guest cannot act for them', () => {
    const { table, ada, bo } = adaAndBoPlaying();
    table.act(ada);
    table.disconnect(bo);
    expectOnlyError(table.act(ada), 'illegalAction', undefined, 'notYourTurn');
    expect(table.actor()).toBe(bo);
  });
});

// ---- message order when the status changes ----

describe('message order when the status changes', () => {
  it('puts the room message (ended) after the final updates', () => {
    const { table, ada, bo } = adaAndBoPlaying({ rules: twoTurnRules });
    table.act(ada);
    const out = table.act(bo);
    expect(table.room.status).toBe('ended');
    expect(types(out)).toEqual(['update', 'update', 'room', 'room']);
    expect(roomStatuses(out)).toEqual(['ended', 'ended']);
    expect(out[0]?.message).toMatchObject({ type: 'update', events: [{ type: 'cardDrawn' }, { type: 'gameEnded' }], legal: [] });
    expect(updateOf(out[0]!)?.view?.phase).toBe('ended');
  });

  it('sends no room message for an Action that does not change the status', () => {
    const { table, ada } = adaAndBoPlaying();
    expect(types(table.act(ada))).not.toContain('room');
  });
});

// ---- errors ----

describe('errors', () => {
  type Scenario = { label: string; code: string; rule?: string; run: () => { table: Table; send: (ref?: string) => Outgoing[] } };

  const withRef = <M extends ClientMessage>(message: M, ref?: string): M => (ref === undefined ? message : { ...message, ref });

  /**
   * Ada and Bo seated (and playing, if `playing`); `message` comes from Ada,
   * from Bo, or from Cy, a Guest without a Seat who joins last.
   */
  const scenario = (playing: boolean, from: 'ada' | 'bo' | 'cy', message: ClientMessage) => () => {
    const setup = playing ? adaAndBoPlaying() : adaAndBoSeated();
    const sender = from === 'cy' ? setup.table.join('Cy') : setup[from];
    return { table: setup.table, send: (ref?: string) => setup.table.send(sender, withRef(message, ref)) };
  };

  const scenarios: Scenario[] = [
    { label: 'a second hello', code: 'badMessage', run: scenario(false, 'ada', { type: 'hello', name: 'Ada' }) },
    { label: 'sit on a taken Seat', code: 'seatTaken', run: scenario(false, 'bo', { type: 'sit', seat: 0 }) },
    { label: 'leaveSeat by a Guest without a Seat', code: 'notSeated', run: scenario(false, 'cy', { type: 'leaveSeat' }) },
    { label: 'clearSeat by a Guest who is not Host', code: 'notHost', run: scenario(false, 'bo', { type: 'clearSeat', seat: 0 }) },
    { label: 'clearSeat on a connected Guest', code: 'badSeat', run: scenario(false, 'ada', { type: 'clearSeat', seat: 1 }) },
    { label: 'clearSeat on an empty Seat', code: 'badSeat', run: scenario(false, 'ada', { type: 'clearSeat', seat: 2 }) },
    ...[0, 1].map((seated) => ({
      label: `start with ${seated} seated Guests`,
      code: 'tooFewSeated',
      run: () => {
        const table = new Table();
        const ada = table.join('Ada');
        table.join('Bo');
        if (seated === 1) table.sit(ada, 0);
        return { table, send: (ref?: string) => table.send(ada, withRef({ type: 'start' }, ref)) };
      },
    })),
    { label: 'start by a Guest who is not Host', code: 'notHost', run: scenario(false, 'bo', { type: 'start' }) },
    { label: 'start while playing', code: 'wrongStatus', run: scenario(true, 'ada', { type: 'start' }) },
    { label: 'action before the start', code: 'wrongStatus', run: scenario(false, 'ada', { type: 'action', action: drawDeck }) },
    { label: 'action by a Guest without a Seat', code: 'notSeated', run: scenario(true, 'cy', { type: 'action', action: drawDeck }) },
    { label: 'an action out of turn', code: 'illegalAction', rule: 'notYourTurn', run: scenario(true, 'bo', { type: 'action', action: drawDeck }) },
    {
      label: 'an Action the Rules do not know',
      code: 'illegalAction',
      rule: 'notBuiltYet',
      run: scenario(true, 'ada', { type: 'action', action: { type: 'drawTickets' } }),
    },
  ];

  it.each(scenarios)('$label: $code goes only to the sender, with the ref, and changes nothing', ({ code, rule, run }) => {
    const { table, send } = run();
    const before = snapshot(table.room.roomState);
    const info = table.room.info();
    expectOnlyError(send('ref-1'), code, 'ref-1', rule);
    expectOnlyError(send(''), code, '', rule);
    expect(table.room.roomState).toEqual(before);
    expect(table.room.info()).toEqual(info);
  });

  it.each(scenarios)('$label: $code has no ref when the client sent none', ({ code, rule, run }) => {
    const out = run().send();
    expectOnlyError(out, code, undefined, rule);
    expect(out[0]?.message).not.toHaveProperty('ref');
  });
});

// ---- Guests who leave ----

describe('Guests who leave', () => {
  it('removes a Guest without a Seat whose last Connection closes, and their old Guest token makes a new Guest', () => {
    const table = new Table();
    const ada = table.join('Ada');
    const bo = table.join('Bo');
    const oldToken = table.tokenOf(bo);
    expect(recipients(table.disconnect(bo))).toEqual([ada]);
    expect(table.room.info().guests.map((guest) => guest.id)).toEqual([ada]);
    expect(table.room.roomState.guests.some((guest) => guest.token === oldToken)).toBe(false);
    const { guestId, out } = table.hello('Bo', oldToken);
    expect(guestId).not.toBe(bo);
    expect(out[0]?.message).toMatchObject({ type: 'welcome', guestId, token: expect.not.stringMatching(oldToken) });
  });

  it('removes a Guest without a Seat who disconnects during a Game, and keeps a seated Guest who does', () => {
    const { table, ada, bo } = adaAndBoPlaying();
    const cy = table.join('Cy');
    table.disconnect(cy);
    table.disconnect(bo);
    expect(table.room.info().guests.map((guest) => [guest.id, guest.connected])).toEqual([
      [ada, true],
      [bo, false],
    ]);
  });

  it('counts only the Guests still in the Room toward the limit', () => {
    const table = new Table();
    const guests = Array.from({ length: GUESTS_MAX }, (_, i) => table.join(`P${i}`));
    expect(table.hello('Late').guestId).toBeNull();
    table.disconnect(guests[5]!);
    expect(table.hello('Late').guestId).not.toBeNull();
  });

  it('drops Guests without a Seat who are not connected when the Room is loaded', () => {
    const table = new Table();
    const ada = table.join('Ada');
    const bo = table.join('Bo');
    const cy = table.join('Cy');
    table.sit(bo, 0);
    const restored = new Room(snapshot(table.room.roomState), testDeps(), [cy]);
    expect(restored.info().guests.map((guest) => guest.id)).toEqual([bo, cy]);
    expect(restored.roomState.guests.some((guest) => guest.id === ada)).toBe(false);
  });
});

// ---- scores ----

describe('scores', () => {
  it('appear in RoomInfo only when the Game has ended, also for a Guest who comes back after the end', () => {
    const { table, ada, bo } = adaAndBoSeated({ rules: twoTurnRules });
    expect(table.room.info().scores).toBeNull();
    table.send(ada, { type: 'start' });
    expect(table.room.info().scores).toBeNull();
    table.act(ada);
    expect(table.room.info().scores).toBeNull();
    table.act(bo);
    expect(table.room.status).toBe('ended');

    const expected = stubRules.score(table.room.roomState.game!.state);
    expect(expected.map((score) => [score.player, score.total])).toEqual([
      ['s0', 1],
      ['s1', 1],
    ]);
    const rooms = roomSnapshots(table.received(ada));
    expect(rooms.slice(0, -1).every((room) => room.scores === null)).toBe(true);
    expect(rooms.at(-1)).toMatchObject({ status: 'ended', scores: expected });

    table.disconnect(bo);
    expect(table.hello('Bo', table.tokenOf(bo)).out[0]?.message).toMatchObject({ type: 'welcome', room: { status: 'ended', scores: expected } });
  });
});

// ---- Game record ----

describe('Game record', () => {
  /** Ada (s0) and Bo (s1) take one accepted Turn each; three other Actions are rejected on the way. */
  function playWithRejectedActions() {
    const setup = adaAndBoSeated();
    const { table, ada, bo } = setup;
    expect(table.room.roomState.game).toBeNull();
    table.send(ada, { type: 'start' });
    table.act(bo); // not Bo's Turn: rejected
    table.act(ada, { type: 'drawTickets' }); // the stub does not know it: rejected
    table.act(ada);
    table.act(ada); // not Ada's Turn: rejected
    table.act(bo);
    return setup;
  }

  it('holds the setup input, the rules version, and every accepted Action in order', () => {
    const { table } = playWithRejectedActions();
    expect(table.room.roomState.game?.record).toEqual({
      config: {
        seed: 1,
        map: stubMap,
        seats: [
          { id: 's0', name: 'Ada', color: 'red' },
          { id: 's1', name: 'Bo', color: 'blue' },
        ],
      },
      rulesVersion: STUB_RULES_VERSION,
      actions: [
        { player: 's0', action: drawDeck },
        { player: 's1', action: drawDeck },
      ],
    });
  });

  it('replays through the Rules to the same Game state the Room holds, for a whole Game', () => {
    const { table } = adaAndBoPlaying();
    table.join('Cy');
    table.playToEnd();
    const { state, record } = table.room.roomState.game!;
    expect(record.actions).toHaveLength(12);
    let replayed = stubRules.setup(record.config);
    for (const { player, action } of record.actions) {
      const result = stubRules.apply(replayed, player, action);
      if (!result.ok) throw new Error(`Replay failed: ${result.error.code}`);
      replayed = result.state;
    }
    expect(replayed).toEqual(state);
  });

  it('is never sent to a client', () => {
    const { table, ada, bo } = playWithRejectedActions();
    for (const guestId of [ada, bo]) {
      const text = JSON.stringify(table.received(guestId));
      expect(text).not.toContain('rulesVersion');
      expect(text).not.toContain('"config"');
    }
  });
});

// ---- failures change nothing ----

describe('failures change nothing', () => {
  it('a hello that throws while building its messages adds no Guest, so a retry does not add two', () => {
    const { room } = endedRoom(brokenScore);
    const before = snapshot(room.roomState);
    expect(() => room.hello({ type: 'hello', name: 'Cy' })).toThrow('score exploded');
    expect(() => room.hello({ type: 'hello', name: 'Cy' })).toThrow('score exploded');
    expect(room.roomState).toEqual(before);
    expect(room.roomState.guests).toHaveLength(2);
  });

  it('an Action that throws while building the final room message commits neither the Game nor its record', () => {
    const { table, ada, bo } = adaAndBoPlaying({ rules: { ...twoTurnRules, score: brokenScore.score } });
    table.act(ada);
    const before = snapshot(table.room.roomState);
    expect(() => table.room.receive(bo, { type: 'action', action: drawDeck })).toThrow('score exploded');
    expect(table.room.roomState).toEqual(before);
    expect(table.room.status).toBe('playing');
  });

  it('an Action that throws in the Rules changes nothing', () => {
    const broken: Rules = {
      ...stubRules,
      apply: () => {
        throw new Error('rules exploded');
      },
    };
    const { table, ada } = adaAndBoPlaying({ rules: broken });
    const before = snapshot(table.room.roomState);
    expect(() => table.room.receive(ada, { type: 'action', action: drawDeck })).toThrow('rules exploded');
    expect(table.room.roomState).toEqual(before);
  });

  it('a disconnect that throws keeps the Guest connected', () => {
    const { room, bo } = endedRoom(brokenScore);
    expect(() => room.disconnect(bo)).toThrow('score exploded');
    // Had the throw left Bo disconnected, this second disconnect would return [] without building a room message.
    expect(() => room.disconnect(bo)).toThrow('score exploded');
  });
});

// ---- hidden information ----

describe('hidden information', () => {
  /**
   * Ada (s0) and Bo (s1) play a whole stub Game while Cy, without a Seat,
   * looks on. Before each Turn, the other Guests try to act out of turn; Bo
   * drops out and comes back once. Returns every Guest with the Player they
   * play, or null for Cy.
   */
  function playWholeGame(overrides: Partial<RoomDeps> = {}) {
    const { table, ada, bo } = adaAndBoPlaying(overrides);
    const cy = table.join('Cy');
    table.playToEnd((turn, actor) => {
      // Mistakes and illegal Actions on the way: their answers go to the sender only.
      table.act(actor === ada ? bo : ada);
      table.act(cy);
      if (turn === 2) {
        table.disconnect(bo);
        table.hello('Bo', table.tokenOf(bo));
      }
    });
    const guests: { id: GuestId; player: PlayerId | null }[] = [
      { id: ada, player: 's0' },
      { id: bo, player: 's1' },
      { id: cy, player: null },
    ];
    return { table, guests };
  }

  it('never sends a Guest without a Seat a Player view or legal Actions', () => {
    const { table, guests } = playWholeGame();
    for (const guest of guests.filter((g) => g.player === null)) {
      const updates = updatesIn(table.received(guest.id));
      expect(updates.length).toBeGreaterThan(3);
      for (const update of updates) expect(Object.keys(update).sort()).toEqual(['events', 'type']);
    }
  });

  it("sends each seated Guest only their own Seat's Player view and legal Actions in every update", () => {
    const { table, guests } = playWholeGame();
    for (const { id, player } of guests) {
      if (player === null) continue;
      const updates = updatesIn(table.received(id));
      expect(updates.length).toBeGreaterThan(3);
      for (const update of updates) {
        expect(update.view?.me.id).toBe(player);
        expect(update.view?.opponents.map((o) => o.id)).not.toContain(player);
        // Legal Actions only on the Guest's own Turn: they are this Seat's, not the acting Player's.
        const myTurn = update.view?.currentPlayer === player && update.view.phase !== 'ended';
        expect(update.legal).toEqual(myTurn ? [drawDeck] : []);
      }
    }
  });

  it("never sends a Guest another Guest's token", () => {
    const { table, guests } = playWholeGame();
    for (const guest of guests) {
      const text = JSON.stringify(table.received(guest.id));
      expect(text).toContain(table.tokenOf(guest.id));
      for (const other of guests.filter((g) => g.id !== guest.id)) expect(text).not.toContain(table.tokenOf(other.id));
    }
  });

  it('keeps a Train card drawn from the Deck hidden in the Game events for everybody, the drawer too', () => {
    const { table, guests } = playWholeGame();
    for (const { id } of guests) {
      const draws = updatesIn(table.received(id))
        .flatMap((u) => u.events)
        .filter((e): e is Extract<GameEvent, { type: 'cardDrawn' }> => e.type === 'cardDrawn' && e.from === 'deck');
      expect(draws).toHaveLength(12);
      for (const draw of draws) expect(draw.card).toBe('hidden');
    }
  });

  it('keeps a Deck draw hidden even when the Rules put the Train card in the Game event', () => {
    const revealing: Rules = {
      ...stubRules,
      apply: (state, player, action) => {
        const result = stubRules.apply(state, player, action);
        if (!result.ok) return result;
        const events = result.events.map((e) => (e.type === 'cardDrawn' ? { ...e, card: state.deck[0]! } : e));
        return { ...result, events };
      },
    };
    const { table, guests } = playWholeGame({ rules: revealing });
    for (const { id } of guests) {
      const cards = updatesIn(table.received(id)).flatMap((u) => u.events.flatMap((e) => (e.type === 'cardDrawn' ? [e.card] : [])));
      expect(new Set(cards)).toEqual(new Set(['hidden']));
    }
  });

  it('shows the drawer their Train card in their own Player view', () => {
    const { table, ada, bo } = adaAndBoPlaying();
    const out = table.act(ada);
    const viewFor = (guestId: GuestId) => out.flatMap((o) => (o.to === 'guest' && o.guestId === guestId ? [updateOf(o)?.view] : []))[0];
    // The stub's Deck starts at the Train card its Seed picks; the fixture's Seed 1 picks 'orange'.
    expect(viewFor(ada)?.me.hand.orange).toBe(1);
    expect(viewFor(bo)?.opponents.find((o) => o.id === 's0')?.handSize).toBe(1);
    expect(JSON.stringify(viewFor(bo))).not.toContain('"orange":1');
  });

  it('sends only declared public Game event fields to seated and unseated Guests', () => {
    const expected: GameEvent[] = [
      { type: 'cardDrawn', player: 's0', from: 'deck', card: 'hidden' },
      { type: 'cardDrawn', player: 's1', from: 'market', card: 'blue' },
      { type: 'marketReset' },
      { type: 'routeClaimed', player: 's1', routeId: 'west', points: 7 },
      { type: 'ticketsDrawn', player: 's0', count: 3 },
      { type: 'ticketsKept', player: 's1', count: 2 },
      { type: 'finalRoundStarted', by: 's1' },
      { type: 'turnSkipped', player: 's0' },
      { type: 'gameEnded' },
    ];
    const leaky: Rules = {
      ...stubRules,
      apply: (state, player, action) => {
        const result = stubRules.apply(state, player, action);
        if (!result.ok) return result;
        const secret = { type: 'secretPeek', player, deck: state.deck } as unknown as GameEvent;
        const events = expected.map((event) => ({
          ...(event.type === 'cardDrawn' && event.from === 'deck' ? { ...event, card: state.deck[0]! } : event),
          deck: state.deck,
        }));
        return { ...result, events: [secret, ...events] };
      },
    };
    const { table, ada, bo } = adaAndBoPlaying({ rules: leaky });
    const cy = table.join('Cy');
    const out = table.act(ada);
    expect(recipients(out)).toEqual([ada, bo, cy]);
    for (const delivery of out) expect(updateOf(delivery)?.events).toStrictEqual(expected);
  });

  it('never puts a Guest token in info() or a room message', () => {
    const { table, guests } = playWholeGame();
    const roomTexts = [table.room.info(), ...guests.flatMap((guest) => roomSnapshots(table.received(guest.id)))].map((room) => JSON.stringify(room));
    for (const text of roomTexts) {
      for (const guest of guests) expect(text).not.toContain(table.tokenOf(guest.id));
      expect(text).not.toContain('token');
    }
  });
});
