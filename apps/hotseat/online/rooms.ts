// STOP-GAP (issues #42, #58): the Rooms of the online hot-seat mode, with no
// I/O. A Room has a Room code, a Lobby where Guests take Seats, choose a name
// and a colour, and get Ready, and then one Game at a time. After the Game,
// "Play again" brings the same Guests back to the Lobby of the same Room.
// The Node server keeps many Rooms in memory (`Rooms`); the Cloudflare Worker
// keeps one Room in each Durable Object. Both use `Room`. Delete this folder
// when the Rooms server (apps/server, #8 #20 #21) lands.
import type { GameMap, PlayerId, SeatConfig } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import { broadcast, MAX_MESSAGE, newGame, playAction, replay, type GameRecord, type OnlineGame } from './games.js';
import type { ClientMessage, Created, Gone, LobbyError, LobbyErrorCode, LobbyState, SeatError, Welcome } from './protocol.js';

export const MAX_SEATS = 4;
export const MIN_PLAYERS = 2;
/** The longest name, in characters. */
export const NAME_MAX = 20;
/** The most Rooms the Node server holds in memory. A Room with nobody connected leaves memory first; its record stays on disk. */
export const MAX_ROOMS = 50;
/** The colours a Guest may choose. None of them looks like a Train card colour. */
export const PLAYER_COLORS = ['#0f9d9a', '#e0569b', '#8b5a2b', '#8cc63f', '#5b6b8c'];

/** No 0, O, 1, I, or L: a Room code is easy to read aloud and to type. */
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
const ROOM_CODE = new RegExp(`^[${CODE_LETTERS}]{${CODE_LENGTH}}$`);
/** A Guest token: 128 random bits as hex. */
const TOKEN = /^[0-9a-f]{32}$/;

/** The Room code in `text`, in capitals, or null if `text` is not one. */
export function parseRoomCode(text: string): string | null {
  const code = text.toUpperCase();
  return ROOM_CODE.test(code) ? code : null;
}

/** A new random Room code. Rejection sampling keeps every character equally likely. */
export function newRoomCode(): string {
  const limit = 256 - (256 % CODE_LETTERS.length);
  let code = '';
  while (code.length < CODE_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(CODE_LENGTH * 2))) {
      if (byte < limit && code.length < CODE_LENGTH) code += CODE_LETTERS[byte % CODE_LETTERS.length];
    }
  }
  return code;
}

export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The Seed of a new Game: 32 random bits. Nobody sees it before the Game ends. */
export function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}

/**
 * A name after cleaning: runs of white space become one space, control and
 * bidi control characters go, and the ends are trimmed. Null when it is empty,
 * longer than NAME_MAX characters, or has nothing visible.
 */
export function cleanName(input: unknown): string | null {
  if (typeof input !== 'string' || input.length > NAME_MAX * 8) return null;
  const name = input.normalize('NFC')
    .replace(/[‪-‮⁦-⁩‎‏]/gu, '')
    .replace(/\s+/gu, ' ')
    .replace(/\p{Cc}/gu, '')
    .trim();
  if ([...name].length > NAME_MAX || !/[\p{L}\p{N}\p{S}\p{P}]/u.test(name)) return null;
  return name;
}

/** A Guest and their Seat. The token is the Guest's secret: it goes only to this Guest, once, in `welcome`. */
export interface GuestRecord {
  id: string;
  token: string;
  name: string;
  color: string;
  ready: boolean;
  /** The Player this Guest plays in the current Game, or null in the Lobby. */
  player: PlayerId | null;
}

/** Everything a Room stores: its Guests in Seat order, and the current Game record. */
export interface RoomRecord {
  code: string;
  createdAt: string;
  host: string;
  nextGuest: number;
  gamesPlayed: number;
  guests: GuestRecord[];
  game: GameRecord | null;
}

/** The storage of one Room. The Durable Object keeps it in SQLite, the Node server in a file. */
export interface RoomStore {
  /** The stored Room record, with every accepted Action of its Game in order, or null for no Room. */
  load(): RoomRecord | null;
  /** Store the Room record after a change. */
  save(record: RoomRecord): void;
}

/**
 * One open WebSocket to a Room. `hello` is true once the page said `hello`:
 * the Room sends nothing before that, so a page never reads a Lobby that does
 * not know its Guest token yet. `guest` is the Guest this Connection speaks
 * for, or null for a person who has not joined. The Room sets both. The
 * Durable Object keeps them in the WebSocket's attachment, so they survive
 * hibernation.
 */
export interface RoomConnection {
  hello: boolean;
  guest: string | null;
  send(text: string): void;
  close(): void;
}

export interface RoomOptions {
  map?: GameMap;
  /** A fresh unguessable Guest token. */
  token?: () => string;
  /** The Seed of a new Game. */
  seed?: () => number;
  now?: () => Date;
}

export type RoomStatus = 'lobby' | 'playing' | 'ended';
export type CreateError = { error: 'badName' | 'roomExists' | 'tooManyRooms' };

/**
 * One Room. Every call gets the open Connections again, because the Durable
 * Object can hibernate between any two calls; the Room state comes back from
 * the store, and its Game by replay of the Game record.
 */
export class Room {
  private record: RoomRecord | null = null;
  private game: OnlineGame | null = null;
  private loaded = false;
  private readonly map: GameMap;
  private readonly token: () => string;
  private readonly seed: () => number;
  private readonly now: () => Date;

  constructor(private readonly store: RoomStore, options: RoomOptions = {}) {
    this.map = options.map ?? US_MAP;
    this.token = options.token ?? randomToken;
    this.seed = options.seed ?? randomSeed;
    this.now = options.now ?? (() => new Date());
  }

  /** Make this Room, with its first Guest as the Host. Refuses when the Room exists already. */
  create(code: string, input: unknown): Created | CreateError {
    if (this.load()) return { error: 'roomExists' };
    const name = cleanName((input as { name?: unknown } | null)?.name);
    if (!name) return { error: 'badName' };
    const token = this.token();
    this.record = {
      code,
      createdAt: this.now().toISOString(),
      host: 'g1',
      nextGuest: 2,
      gamesPlayed: 0,
      guests: [{ id: 'g1', token, name, color: PLAYER_COLORS[0]!, ready: true, player: null }],
      game: null,
    };
    this.store.save(this.record);
    return { code, token };
  }

  get exists(): boolean {
    return this.load() !== null;
  }

  get status(): RoomStatus | null {
    const record = this.load();
    if (!record) return null;
    if (!this.game) return 'lobby';
    return this.game.ended ? 'ended' : 'playing';
  }

  /** The Room record and its Game, for tests and the Node server. */
  get current(): { record: RoomRecord; game: OnlineGame | null } | null {
    const record = this.load();
    return record ? { record, game: this.game } : null;
  }

  /** A Connection closed: tell everybody else who is connected now. */
  changed(open: readonly RoomConnection[]): void {
    if (this.load()) this.broadcastAll(open);
  }

  /** One text message from a Connection. `open` holds every open Connection, `from` too. Malformed and oversized messages are ignored. */
  receive(from: RoomConnection, open: readonly RoomConnection[], text: string): void {
    if (text.length > MAX_MESSAGE) return;
    let message: ClientMessage;
    try {
      message = JSON.parse(text) as ClientMessage;
    } catch {
      return;
    }
    if (!message || typeof message !== 'object') return;
    const record = this.load();
    if (!record) return gone(from, 'noRoom');
    const guest = from.guest === null ? undefined : record.guests.find((g) => g.id === from.guest);
    if (from.guest !== null && !guest) from.guest = null; // Removed meanwhile.
    if (message.type === 'hello') return this.hello(record, from, open, message.token);
    if (!from.hello) return replyGame(from, { type: 'error', code: 'badMessage' });
    switch (message.type) {
      case 'join': return this.join(record, from, open, message.name);
      case 'act': {
        const player = guest?.player;
        if (!this.game || !guest || !player) return replyGame(from, { type: 'error', code: 'noSeat' });
        if (!playAction(this.game, { player, send: (t) => from.send(t) }, message.action)) return;
        this.save();
        return this.broadcastAll(open);
      }
    }
    if (!guest) {
      const known = ['name', 'color', 'ready', 'remove', 'leave', 'start', 'again'];
      return known.includes(message.type) ? lobbyError(from, 'notJoined') : replyGame(from, { type: 'error', code: 'badMessage' });
    }
    switch (message.type) {
      case 'name': return this.rename(guest, from, open, message.name);
      case 'color': return this.recolor(record, guest, from, open, message.color);
      case 'ready': return this.ready(guest, from, open, message.ready);
      case 'remove': return this.remove(record, guest, from, open, message.seat);
      case 'leave': return this.leave(record, guest, from, open);
      case 'start': return this.start(record, guest, from, open);
      case 'again': return this.again(record, from, open);
      default: return replyGame(from, { type: 'error', code: 'badMessage' });
    }
  }

  private hello(record: RoomRecord, from: RoomConnection, open: readonly RoomConnection[], token: unknown): void {
    const guest = typeof token === 'string' && TOKEN.test(token) ? record.guests.find((g) => g.token === token) : undefined;
    from.hello = true;
    from.guest = guest?.id ?? null;
    if (guest) return this.broadcastAll(open);
    if (this.game) return gone(from, 'playing');
    from.send(JSON.stringify(this.lobbyState(record, null, open)));
  }

  private join(record: RoomRecord, from: RoomConnection, open: readonly RoomConnection[], input: unknown): void {
    if (from.guest !== null) return lobbyError(from, 'alreadyJoined');
    if (this.game) return lobbyError(from, 'wrongStatus');
    if (record.guests.length >= MAX_SEATS) return lobbyError(from, 'roomFull');
    const name = cleanName(input);
    if (!name) return lobbyError(from, 'badName');
    const color = PLAYER_COLORS.find((c) => !record.guests.some((g) => g.color === c))!;
    const guest: GuestRecord = { id: `g${record.nextGuest++}`, token: this.token(), name, color, ready: false, player: null };
    record.guests.push(guest);
    this.save();
    from.guest = guest.id;
    from.send(JSON.stringify({ type: 'welcome', you: guest.id, token: guest.token } satisfies Welcome));
    this.broadcastAll(open);
  }

  private rename(guest: GuestRecord, from: RoomConnection, open: readonly RoomConnection[], input: unknown): void {
    if (this.game) return lobbyError(from, 'wrongStatus');
    const name = cleanName(input);
    if (!name) return lobbyError(from, 'badName');
    guest.name = name;
    this.save();
    this.broadcastAll(open);
  }

  private recolor(record: RoomRecord, guest: GuestRecord, from: RoomConnection, open: readonly RoomConnection[], color: unknown): void {
    if (this.game) return lobbyError(from, 'wrongStatus');
    if (typeof color !== 'string' || !PLAYER_COLORS.includes(color)) return lobbyError(from, 'badColor');
    if (record.guests.some((g) => g !== guest && g.color === color)) return lobbyError(from, 'colorTaken');
    guest.color = color;
    this.save();
    this.broadcastAll(open);
  }

  private ready(guest: GuestRecord, from: RoomConnection, open: readonly RoomConnection[], ready: unknown): void {
    if (this.game) return lobbyError(from, 'wrongStatus');
    if (typeof ready !== 'boolean') return replyGame(from, { type: 'error', code: 'badMessage' });
    // The Host is always Ready: starting the Game is their Ready.
    guest.ready = guest.id === this.record!.host ? true : ready;
    this.save();
    this.broadcastAll(open);
  }

  private remove(record: RoomRecord, guest: GuestRecord, from: RoomConnection, open: readonly RoomConnection[], seat: unknown): void {
    if (guest.id !== record.host) return lobbyError(from, 'notHost');
    if (this.game) return lobbyError(from, 'wrongStatus');
    const target = record.guests.find((g) => g.id === seat);
    if (!target || target.id === record.host) return lobbyError(from, 'noSuchSeat');
    this.dropGuest(record, target, open, 'removed');
  }

  private leave(record: RoomRecord, guest: GuestRecord, from: RoomConnection, open: readonly RoomConnection[]): void {
    if (this.game) return lobbyError(from, 'wrongStatus');
    if (guest.id === record.host) return lobbyError(from, 'hostCannotLeave');
    this.dropGuest(record, guest, open, 'left');
  }

  /** The Guest leaves the Room: their token stops working and every Connection of theirs closes. */
  private dropGuest(record: RoomRecord, guest: GuestRecord, open: readonly RoomConnection[], reason: Gone['reason']): void {
    record.guests = record.guests.filter((g) => g !== guest);
    this.save();
    const theirs = open.filter((c) => c.guest === guest.id);
    for (const c of theirs) gone(c, reason);
    this.broadcastAll(open.filter((c) => !theirs.includes(c)));
  }

  private start(record: RoomRecord, guest: GuestRecord, from: RoomConnection, open: readonly RoomConnection[]): void {
    if (guest.id !== record.host) return lobbyError(from, 'notHost');
    if (this.game) return lobbyError(from, 'wrongStatus');
    if (record.guests.length < MIN_PLAYERS) return lobbyError(from, 'tooFewPlayers');
    if (record.guests.some((g) => !g.ready)) return lobbyError(from, 'notReady');
    const seats: SeatConfig[] = record.guests.map((g, i) => ({ id: `p${i + 1}`, name: g.name, color: g.color }));
    record.gamesPlayed++;
    this.game = newGame(`${record.code}-${record.gamesPlayed}`, this.map, seats, this.seed(), this.now().toISOString());
    record.guests.forEach((g, i) => { g.player = seats[i]!.id; });
    record.game = this.game.record;
    this.save();
    // A person who watched the Lobby without joining has no Seat in this Game.
    // A page that has not said hello yet stays: it may hold a Guest token.
    const watchers = open.filter((c) => c.hello && c.guest === null);
    for (const c of watchers) gone(c, 'playing');
    this.broadcastAll(open.filter((c) => !watchers.includes(c)));
  }

  private again(record: RoomRecord, from: RoomConnection, open: readonly RoomConnection[]): void {
    if (!this.game) return from.send(JSON.stringify(this.lobbyState(record, from.guest, open)));
    if (!this.game.ended) return lobbyError(from, 'wrongStatus');
    this.game = null;
    record.game = null;
    for (const g of record.guests) { g.player = null; g.ready = g.id === record.host; }
    this.save();
    this.broadcastAll(open);
  }

  /** Send every open Connection that said hello what it may see now: the Lobby, or its own Player's Game state. */
  private broadcastAll(all: readonly RoomConnection[]): void {
    const record = this.record!;
    const open = all.filter((c) => c.hello);
    if (!this.game) {
      for (const c of open) c.send(JSON.stringify(this.lobbyState(record, c.guest, open)));
      return;
    }
    const game = this.game;
    game.connections.clear();
    for (const c of open) {
      const player = c.guest === null ? null : record.guests.find((g) => g.id === c.guest)?.player;
      if (player) game.connections.add({ player, send: (t) => c.send(t) });
    }
    broadcast(game);
  }

  private lobbyState(record: RoomRecord, you: string | null, open: readonly RoomConnection[]): LobbyState {
    return {
      type: 'lobby',
      code: record.code,
      you,
      host: record.host,
      seats: record.guests.map((g) => ({ id: g.id, name: g.name, color: g.color, ready: g.ready, connected: open.some((c) => c.guest === g.id) })),
      maxSeats: MAX_SEATS,
      minPlayers: MIN_PLAYERS,
      colors: PLAYER_COLORS,
    };
  }

  private save(): void {
    this.store.save(this.record!);
  }

  private load(): RoomRecord | null {
    if (this.loaded) return this.record;
    const record = this.store.load();
    if (record?.game) {
      // A record that no longer replays (another rules version) throws here,
      // on every call, so nothing can overwrite the stored record.
      this.game = replay(record.game);
      record.game = this.game.record;
    }
    this.record = record;
    this.loaded = true;
    return record;
  }
}

function lobbyError(to: RoomConnection, code: LobbyErrorCode): void {
  to.send(JSON.stringify({ type: 'lobbyError', code } satisfies LobbyError));
}

function replyGame(to: RoomConnection, message: SeatError): void {
  to.send(JSON.stringify(message));
}

function gone(to: RoomConnection, reason: Gone['reason']): void {
  to.send(JSON.stringify({ type: 'gone', reason } satisfies Gone));
  to.guest = null;
  to.close();
}

/** One open WebSocket on the Node server, and the Room it belongs to. */
export interface NodeConnection extends RoomConnection {
  readonly code: string;
}

export interface RoomsOptions extends RoomOptions {
  /** Called with the Room record after every change. */
  save(record: RoomRecord): void;
  /** The stored record of a Room that is not in memory, or null. */
  load(code: string): RoomRecord | null;
  maxRooms?: number;
}

/**
 * Every Room of the Node server. At most `maxRooms` stay in memory. A Room
 * with no open Connection leaves memory when space is needed, and comes back
 * from its stored record when somebody opens its Join link again.
 */
export class Rooms {
  private readonly rooms = new Map<string, { room: Room; open: Set<NodeConnection>; used: number }>();
  private readonly maxRooms: number;
  private clock = 0;

  constructor(private readonly options: RoomsOptions) {
    this.maxRooms = options.maxRooms ?? MAX_ROOMS;
  }

  get size(): number {
    return this.rooms.size;
  }

  create(input: unknown): Created | CreateError {
    if (!this.makeSpace()) return { error: 'tooManyRooms' };
    for (let i = 0; i < 20; i++) {
      const code = newRoomCode();
      if (this.rooms.has(code)) continue;
      const room = new Room(this.store(code), this.options);
      const result = room.create(code, input);
      if ('error' in result && result.error === 'roomExists') continue;
      if (!('error' in result)) this.rooms.set(code, { room, open: new Set(), used: ++this.clock });
      return result;
    }
    return { error: 'tooManyRooms' };
  }

  /** The Room with this Room code, from memory or from its stored record. Null when there is no such Room or no space. */
  room(code: string): Room | null {
    return this.entry(code)?.room ?? null;
  }

  /** A WebSocket opened to a Room. Null when there is no such Room: answer `gone` and close. */
  open(code: string, send: (text: string) => void, close: () => void): NodeConnection | null {
    const entry = this.entry(code);
    if (!entry) return null;
    const connection: NodeConnection = { code, hello: false, guest: null, send, close };
    entry.open.add(connection);
    return connection;
  }

  receive(connection: NodeConnection, text: string): void {
    const entry = this.rooms.get(connection.code);
    if (!entry || !entry.open.has(connection)) return;
    entry.used = ++this.clock;
    entry.room.receive(connection, [...entry.open], text);
  }

  closed(connection: NodeConnection): void {
    const entry = this.rooms.get(connection.code);
    if (entry?.open.delete(connection)) entry.room.changed([...entry.open]);
  }

  private entry(code: string): { room: Room; open: Set<NodeConnection>; used: number } | null {
    const known = this.rooms.get(code);
    if (known) { known.used = ++this.clock; return known; }
    const record = this.options.load(code);
    if (!record || !this.makeSpace()) return null;
    const room = new Room({ load: () => record, save: (r) => this.options.save(r) }, this.options);
    if (!room.exists) return null;
    const entry = { room, open: new Set<NodeConnection>(), used: ++this.clock };
    this.rooms.set(code, entry);
    return entry;
  }

  private store(code: string): RoomStore {
    return { load: () => this.options.load(code), save: (r) => this.options.save(r) };
  }

  /** Make space for one more Room in memory: drop the least used Room that nobody is connected to. */
  private makeSpace(): boolean {
    if (this.rooms.size < this.maxRooms) return true;
    let oldest: [string, number] | null = null;
    for (const [code, e] of this.rooms) if (e.open.size === 0 && (!oldest || e.used < oldest[1])) oldest = [code, e.used];
    if (!oldest) return false;
    this.rooms.delete(oldest[0]);
    return true;
  }
}
