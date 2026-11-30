// One Room: its Guests, their Seats, its Map, its Game, and the Game record.
// Pure logic with no I/O, so every rule of the Room has a plain unit test.
// The Durable Object (#21) stores RoomState and moves messages to and from
// Connections. The words follow apps/server/GLOSSARY.md.

import type { Action, GameConfig, GameEvent, GameMap, GameState, PlayerId } from '@rallare/engine';
import { publicEvents, type PublicEvents } from './hidden-information.js';
import {
  GUESTS_MAX,
  MIN_SEATED,
  NAME_MAX,
  PROTOCOL_VERSION,
  SEAT_INDEXES,
  errorMessage,
  type ClientMessage,
  type ErrorReason,
  type GuestId,
  type GuestToken,
  type HelloMessage,
  type RoomCode,
  type RoomInfo,
  type RoomStatus,
  type SeatIndex,
  type ServerMessage,
} from './protocol.js';
import type { Rules } from './rules.js';

export interface GuestRecord {
  id: GuestId;
  name: string;
  token: GuestToken;
  /** The Guest's Seat. The only place a Seat assignment is stored. */
  seat: SeatIndex | null;
}

/**
 * Everything needed to replay one Game (pillar 1): the setup input, the rules
 * version, and every accepted Action in order with the Player who took it.
 * Stored with the Room; not sent to clients in v1.
 */
export interface GameRecord {
  config: GameConfig;
  rulesVersion: number;
  actions: { player: PlayerId; action: Action }[];
}

/** The Game a Room holds, and its record. They change together. */
export interface RoomGame {
  state: GameState;
  record: GameRecord;
}

/** Everything the Room stores. Never sent to a client as it is: it holds Guest tokens. */
export interface RoomState {
  version: 1;
  code: RoomCode;
  /** The Room's Map. It never changes, so `welcome` and the Game always agree. */
  map: GameMap;
  /** In join order. The order decides the Host. */
  guests: GuestRecord[];
  /** Null before the Game starts. */
  game: RoomGame | null;
}

export interface RoomDeps {
  rules: Rules;
  newGuestId(): GuestId;
  newToken(): GuestToken;
  newSeed(): number;
}

/** A message for the Connection that sent the request, or for every Connection of a Guest. */
export type Outgoing =
  | { to: 'sender'; message: ServerMessage }
  | { to: 'guest'; guestId: GuestId; message: ServerMessage };

/** Player colours by Seat index. */
const SEAT_COLORS = ['red', 'blue', 'green', 'yellow'] as const satisfies { length: typeof SEAT_INDEXES.length };

/** The Player a Seat becomes when the Game starts: the Rules' id and the Player colour. */
function seatPlayer(index: SeatIndex): { id: PlayerId; color: string } {
  return { id: `s${index}`, color: SEAT_COLORS[index] };
}

export function newRoomState(code: RoomCode, map: GameMap): RoomState {
  return { version: 1, code, map, guests: [], game: null };
}

/** Control characters, and bidi controls that can reorder the text around a name. */
const STRIPPED = /[\p{Cc}\p{Bidi_Control}]/gu;
/** A name needs at least one letter, number, symbol, or punctuation mark. */
const VISIBLE = /[\p{L}\p{N}\p{S}\p{P}]/u;

/**
 * Turns each run of whitespace into one space, removes control and bidi
 * control characters, and trims. Keeps zero-width joiners, so joined emoji and
 * Persian names survive. Null if the name is too long, or has nothing visible.
 */
function cleanName(raw: string): string | null {
  const name = raw.replace(/\s+/gu, ' ').replace(STRIPPED, '').replace(/ {2,}/g, ' ').trim();
  return VISIBLE.test(name) && [...name].length <= NAME_MAX ? name : null;
}

class RoomError extends Error {
  constructor(
    readonly reason: ErrorReason,
    message: string,
  ) {
    super(message);
  }
}

const refuse = (code: Exclude<ErrorReason['code'], 'illegalAction'>, message: string) => new RoomError({ code }, message);

export class Room {
  private connected: Set<GuestId>;
  #roomState: RoomState;

  /**
   * `connected` are the Guests with an open Connection now. A Guest who has
   * left (see `stays`) is not kept, for example a Guest without a Seat who was
   * away while the server restarted.
   */
  constructor(
    roomState: RoomState,
    private readonly deps: RoomDeps,
    connected: Iterable<GuestId> = [],
  ) {
    this.connected = new Set(connected);
    this.#roomState = roomState;
    this.dropGuestsWhoLeft();
  }

  get roomState(): RoomState {
    return this.#roomState;
  }

  get status(): RoomStatus {
    const game = this.#roomState.game;
    if (!game) return 'waiting';
    return game.state.phase === 'ended' ? 'ended' : 'playing';
  }

  info(): RoomInfo {
    const { code, guests, game } = this.#roomState;
    return {
      code,
      status: this.status,
      hostId: this.hostId(),
      seats: SEAT_INDEXES.map((index) => {
        const { id, color } = seatPlayer(index);
        return { index, color, playerId: id, guestId: this.guestInSeat(index)?.id ?? null };
      }),
      guests: guests.map((guest) => ({ id: guest.id, name: guest.name, connected: this.connected.has(guest.id), seat: guest.seat })),
      scores: game && this.status === 'ended' ? this.deps.rules.score(game.state) : null,
    };
  }

  /**
   * The first message on a Connection. A known Guest token brings the same
   * Guest back; otherwise a new Guest joins. `guestId` is null when the hello
   * failed. On a throw, nothing changes.
   */
  hello(message: HelloMessage): { guestId: GuestId | null; out: Outgoing[] } {
    return this.atomically(() => {
      const known = this.#roomState.guests.find((guest) => message.token !== undefined && guest.token === message.token);
      // After the start, the Game holds the name given at setup, so a returning Guest keeps it and the new name is ignored.
      const keepsName = known !== undefined && this.status !== 'waiting';
      const name = keepsName ? known.name : cleanName(message.name);
      if (!name) return { guestId: null, out: error({ code: 'badName' }, `A name is 1 to ${NAME_MAX} characters.`, message.ref) };

      let guest: GuestRecord;
      if (known) {
        guest = this.updateGuest(known.id, { name });
      } else {
        if (this.#roomState.guests.length >= GUESTS_MAX) {
          return { guestId: null, out: error({ code: 'roomFull' }, `A Room holds at most ${GUESTS_MAX} Guests.`, message.ref) };
        }
        guest = { id: this.deps.newGuestId(), name, token: this.deps.newToken(), seat: null };
        this.#roomState = { ...this.#roomState, guests: [...this.#roomState.guests, guest] };
      }
      this.connected.add(guest.id);

      const room = this.info();
      const welcome: ServerMessage = {
        type: 'welcome',
        protocol: PROTOCOL_VERSION,
        guestId: guest.id,
        token: guest.token,
        room,
        map: this.#roomState.map,
      };
      const out: Outgoing[] = [{ to: 'sender', message: welcome }, ...this.broadcastRoom(room)];
      const game = this.#roomState.game;
      if (game && guest.seat !== null) out.push({ to: 'sender', message: this.updateForSeat(game.state, publicEvents([]), guest.seat) });
      return { guestId: guest.id, out };
    });
  }

  /** Every message after hello. On an error or a throw, nothing changes; only the sender hears about an error. */
  receive(guestId: GuestId, message: ClientMessage): Outgoing[] {
    return this.atomically(() => {
      try {
        return this.handle(guestId, message);
      } catch (e) {
        if (e instanceof RoomError) return error(e.reason, e.message, message.ref);
        throw e;
      }
    });
  }

  /**
   * The Guest's last Connection closed. A Guest in a Seat stays, so they can
   * Reconnect, and the Game waits for them. A Guest without a Seat leaves the
   * Room, and their Guest token stops working.
   */
  disconnect(guestId: GuestId): Outgoing[] {
    return this.atomically(() => {
      if (!this.connected.has(guestId)) return [];
      this.connected.delete(guestId);
      this.dropGuestsWhoLeft();
      return this.broadcastRoom();
    });
  }

  /** Runs `change`; if it throws, puts the Room back as it was, so a failure changes nothing. */
  private atomically<T>(change: () => T): T {
    const before = this.#roomState;
    const connectedBefore = new Set(this.connected);
    try {
      return change();
    } catch (e) {
      this.#roomState = before;
      this.connected = connectedBefore;
      throw e;
    }
  }

  private handle(guestId: GuestId, message: ClientMessage): Outgoing[] {
    const guest = this.guest(guestId);
    switch (message.type) {
      case 'hello':
        throw refuse('badMessage', 'This Connection already said hello.');
      case 'sit': {
        this.requireWaiting();
        // Already there: nothing changes, but every request gets an answer.
        if (guest.seat === message.seat) return [{ to: 'sender', message: { type: 'room', room: this.info() } }];
        if (this.guestInSeat(message.seat)) throw refuse('seatTaken', 'That Seat is taken.');
        this.updateGuest(guestId, { seat: message.seat });
        return this.broadcastRoom();
      }
      case 'leaveSeat':
        this.requireWaiting();
        if (guest.seat === null) throw refuse('notSeated', 'You have no Seat.');
        this.updateGuest(guestId, { seat: null });
        return this.broadcastRoom();
      case 'clearSeat':
        this.requireHost(guestId);
        this.requireWaiting();
        this.clearSeat(message.seat);
        return this.broadcastRoom();
      case 'start':
        this.requireHost(guestId);
        this.requireWaiting();
        return this.start();
      case 'action': {
        const game = this.#roomState.game;
        if (!game || this.status !== 'playing') throw refuse('wrongStatus', 'No Game is running.');
        if (guest.seat === null) throw refuse('notSeated', 'Only a Guest in a Seat can act.');
        const player = seatPlayer(guest.seat).id;
        const result = this.deps.rules.apply(game.state, player, message.action);
        if (!result.ok) throw new RoomError({ code: 'illegalAction', rule: result.error.code }, result.error.message);
        const record = { ...game.record, actions: [...game.record.actions, { player, action: message.action }] };
        return this.saveGame({ state: result.state, record }, this.updatesForGuests(result.state, result.events));
      }
    }
  }

  /** Empties a Seat whose Guest is not connected. That Guest leaves the Room. */
  private clearSeat(index: SeatIndex): void {
    const guest = this.guestInSeat(index);
    if (!guest || this.connected.has(guest.id)) {
      throw refuse('badSeat', 'Only a Seat whose Guest is not connected can be cleared.');
    }
    this.updateGuest(guest.id, { seat: null });
    this.dropGuestsWhoLeft();
  }

  private start(): Outgoing[] {
    const seats = SEAT_INDEXES.flatMap((index) => {
      const guest = this.guestInSeat(index);
      return guest ? [{ ...seatPlayer(index), name: guest.name }] : [];
    });
    if (seats.length < MIN_SEATED) throw refuse('tooFewSeated', `A Game needs at least ${MIN_SEATED} Guests in Seats.`);
    const config: GameConfig = { seed: this.deps.newSeed(), map: this.#roomState.map, seats };
    const state = this.deps.rules.setup(config);
    const record: GameRecord = { config, rulesVersion: state.rulesVersion, actions: [] };
    return this.saveGame({ state, record }, this.updatesForGuests(state, []));
  }

  /**
   * Saves the Game and its record, and wraps `updates` in the room messages
   * that a change of status needs: room (playing) first when the Game starts,
   * room (ended) last when it ends, so a client sees the last Turn first.
   */
  private saveGame(game: RoomGame, updates: Outgoing[]): Outgoing[] {
    const starting = this.status === 'waiting';
    const opening = starting ? this.broadcastRoom({ ...this.info(), status: 'playing' }) : [];
    this.#roomState = { ...this.#roomState, game };
    const closing = this.status === 'ended' ? this.broadcastRoom() : [];
    return [...opening, ...updates, ...closing];
  }

  /**
   * One update for each Guest after an accepted Action: a Guest in a Seat gets
   * the Game events they may see, their own Player view, and their legal
   * Actions. A Guest without a Seat gets the public Game events, if any.
   */
  private updatesForGuests(state: GameState, events: GameEvent[]): Outgoing[] {
    // The same public events for every Guest; only the view and legal Actions differ.
    const visible = publicEvents(events);
    return this.#roomState.guests.flatMap((guest): Outgoing[] => {
      if (guest.seat !== null) return [{ to: 'guest', guestId: guest.id, message: this.updateForSeat(state, visible, guest.seat) }];
      return visible.length === 0 ? [] : [{ to: 'guest', guestId: guest.id, message: { type: 'update', events: visible } }];
    });
  }

  private updateForSeat(state: GameState, visible: PublicEvents, seat: SeatIndex): ServerMessage {
    const { rules } = this.deps;
    const player = seatPlayer(seat).id;
    return { type: 'update', events: visible, view: rules.view(state, player), legal: rules.legalActions(state, player) };
  }

  private broadcastRoom(room: RoomInfo = this.info()): Outgoing[] {
    return this.#roomState.guests.map((guest) => ({ to: 'guest', guestId: guest.id, message: { type: 'room', room } }));
  }

  private hostId(): GuestId | null {
    return this.#roomState.guests.find((guest) => this.connected.has(guest.id))?.id ?? null;
  }

  private guestInSeat(index: SeatIndex): GuestRecord | undefined {
    return this.#roomState.guests.find((guest) => guest.seat === index);
  }

  /** A Guest stays in the Room while they have a Seat or an open Connection. */
  private stays(guest: GuestRecord): boolean {
    return guest.seat !== null || this.connected.has(guest.id);
  }

  private dropGuestsWhoLeft(): void {
    const guests = this.#roomState.guests.filter((guest) => this.stays(guest));
    if (guests.length !== this.#roomState.guests.length) this.#roomState = { ...this.#roomState, guests };
  }

  /** Changes one Guest's record and returns the new record. */
  private updateGuest(id: GuestId, change: Partial<Pick<GuestRecord, 'name' | 'seat'>>): GuestRecord {
    const updated = { ...this.guest(id), ...change };
    this.#roomState = { ...this.#roomState, guests: this.#roomState.guests.map((guest) => (guest.id === id ? updated : guest)) };
    return updated;
  }

  private guest(id: GuestId): GuestRecord {
    const guest = this.#roomState.guests.find((other) => other.id === id);
    if (!guest) throw new Error(`No Guest ${id} in Room ${this.#roomState.code}.`);
    return guest;
  }

  private requireWaiting(): void {
    if (this.status !== 'waiting') throw refuse('wrongStatus', 'Only before the Game starts.');
  }

  private requireHost(guestId: GuestId): void {
    if (this.hostId() !== guestId) throw refuse('notHost', 'Only the Host may do this.');
  }
}

function error(reason: ErrorReason, message: string, ref: string | undefined): Outgoing[] {
  return [{ to: 'sender', message: errorMessage(reason, message, ref) }];
}
