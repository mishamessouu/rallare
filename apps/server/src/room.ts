// One Room: its Guests in Seat order, and one Game at a time. Pure logic with
// no I/O, so every rule of the Room has a plain unit test. The Durable Object
// stores RoomState and moves messages to and from Connections. The words
// follow apps/server/GLOSSARY.md.
import { apply, legalActions, score, setup, view, type Action, type GameConfig, type GameEvent, type GameMap, type GameState, type PlayerId, type RouteId, type RuleErrorCode, type SeatConfig } from '@rallare/engine';
import type { LobbyErrorCode, LobbyState } from '../../client/src/table-state.js';
import { MAX_SEATS, MIN_PLAYERS, NAME_MAX, PLAYER_COLORS, PROTOCOL_VERSION, type ClientMessage, type GameMessage, type ServerMessage } from './protocol.js';

/** How many Game events the Room keeps for the log. */
const LOG_LENGTH = 30;

export type GuestId = string;

export interface GuestRecord {
  id: GuestId;
  /** The Guest token: it goes only to this Guest, once. */
  token: string;
  name: string;
  color: string;
  ready: boolean;
  /** The Player this Guest is in the current Game, or null in the Lobby. */
  player: PlayerId | null;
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

export interface RoomGame {
  state: GameState;
  record: GameRecord;
  /** Turns played. The starting ticket choice is not a Turn; a skipped Turn is. */
  turns: number;
  log: GameEvent[];
}

/** Everything the Room stores. Never sent as it is: it holds Guest tokens and the whole Game state. */
export interface RoomState {
  version: 2;
  code: string;
  /** In Seat order, which is join order. The order also decides the Host. */
  guests: GuestRecord[];
  /** Null in the Lobby. */
  game: RoomGame | null;
}

export interface RoomDeps {
  map: GameMap;
  newId(): string;
  /** A fresh unguessable Guest token. */
  newToken(): string;
  newSeed(): GameConfig['seed'];
}

/** The messages that are for the Room itself. `check` is about Connections, so the Durable Object handles it. */
export type RoomMessage = Exclude<ClientMessage, { type: 'check' }>;

/** A message for the Connection that asked, for every Connection of a Guest, or for everybody who has not joined. */
export interface Outgoing {
  to: 'sender' | 'watchers' | { guest: GuestId };
  message: ServerMessage;
}

/** What one message led to. `guest` is who the sending Connection speaks for from now on. */
export interface Answer {
  guest: GuestId | null;
  out: Outgoing[];
}

/**
 * A name after cleaning: runs of white space become one space, control and
 * bidi control characters go, and the ends are trimmed. Null when it is
 * empty, longer than NAME_MAX characters, or has nothing visible.
 */
export function cleanName(input: string): string | null {
  const name = input.normalize('NFC').replace(/\s+/gu, ' ').replace(/[\p{Cc}\p{Bidi_Control}]/gu, '').trim();
  return /[\p{L}\p{N}\p{S}\p{P}]/u.test(name) && [...name].length <= NAME_MAX ? name : null;
}

class Refusal extends Error {
  constructor(readonly reason: ServerMessage & { type: 'error' | 'lobbyError' }) {
    super(reason.code);
  }
}
const refuse = (code: LobbyErrorCode) => new Refusal({ type: 'lobbyError', code });

export class Room {
  /** `online` holds the Guests with an open Connection now. */
  constructor(private current: RoomState, private readonly deps: RoomDeps, private readonly online = new Set<GuestId>()) {}

  static create(code: string, deps: RoomDeps): Room {
    return new Room({ version: 2, code, guests: [], game: null }, deps);
  }

  /** A new object after every change, so the caller can see if there is something to save. */
  get state(): RoomState {
    return this.current;
  }

  /** Adds a Guest from their raw name and returns their Guest token. Null for a bad name. Used for the first Guest of a new Room. */
  addFirst(name: string): string | null {
    const clean = cleanName(name);
    return clean === null ? null : this.add(clean).token;
  }

  /**
   * One message from a Connection that speaks for `from`, or for nobody yet.
   * On a refusal nothing changes and only the sender hears about it. The
   * Durable Object checks that `hello` comes first, once.
   */
  receive(from: GuestId | null, message: RoomMessage): Answer {
    const guest = this.current.guests.find((g) => g.id === from) ?? null;
    try {
      if (message.type === 'hello') return this.hello(message.token);
      if (message.type === 'join') return this.join(guest, message.name);
      if (message.type === 'action') return this.act(guest, message.action);
      if (!guest) throw refuse('notJoined');
      return { guest: guest.id, out: this.lobbyRequest(guest, message) };
    } catch (e) {
      if (e instanceof Refusal) return { guest: guest?.id ?? null, out: [{ to: 'sender', message: e.reason }] };
      throw e;
    }
  }

  /** The last Connection of a Guest closed. They keep their Seat, and the Game waits for them. */
  disconnect(id: GuestId): Outgoing[] {
    return this.online.delete(id) ? this.everybody() : [];
  }

  private hello(token: string | undefined): Answer {
    const guest = this.current.guests.find((g) => g.token === token);
    const welcome: Outgoing = { to: 'sender', message: { type: 'welcome', protocol: PROTOCOL_VERSION } };
    if (guest) {
      this.online.add(guest.id);
      return { guest: guest.id, out: [welcome, ...this.everybody()] };
    }
    return { guest: null, out: [welcome, { to: 'sender', message: this.forWatchers() }] };
  }

  private join(guest: GuestRecord | null, input: string): Answer {
    if (guest) throw refuse('alreadyJoined');
    if (!this.open) throw refuse('wrongStatus');
    if (this.current.guests.length >= MAX_SEATS) throw refuse('roomFull');
    const name = cleanName(input);
    if (name === null) throw refuse('badName');
    this.backToLobby();
    const { id, token } = this.add(name);
    this.online.add(id);
    return { guest: id, out: [{ to: 'sender', message: { type: 'joined', token } }, ...this.everybody()] };
  }

  /** The next free Seat, in the first free colour. */
  private add(name: string): GuestRecord {
    const { guests } = this.current;
    const color = PLAYER_COLORS.find((c) => guests.every((g) => g.color !== c))!;
    const guest: GuestRecord = { id: this.deps.newId(), token: this.deps.newToken(), name, color, ready: false, player: null };
    this.set({ guests: [...guests, guest] });
    return guest;
  }

  private lobbyRequest(guest: GuestRecord, message: Exclude<RoomMessage, { type: 'hello' | 'join' | 'action' }>): Outgoing[] {
    const { guests, game } = this.current;
    if (message.type === 'again') {
      // A running Game ends this way only when a Player is away, so nobody is stuck waiting.
      if (game && !this.ended && guests.every((g) => this.online.has(g.id))) throw refuse('wrongStatus');
      // Already back in the Lobby: somebody else asked first.
      this.backToLobby();
      return this.everybody();
    }
    if (message.type === 'leave') {
      if (game && !this.ended) throw refuse('wrongStatus');
      return this.drop(guest, 'left');
    }
    if (game) throw refuse('wrongStatus');
    switch (message.type) {
      case 'name': {
        const name = cleanName(message.name);
        if (name === null) throw refuse('badName');
        return this.change(guest, { name });
      }
      case 'color':
        if (!PLAYER_COLORS.includes(message.color)) throw refuse('badColor');
        if (guests.some((g) => g !== guest && g.color === message.color)) throw refuse('colorTaken');
        return this.change(guest, { color: message.color });
      case 'ready':
        return this.change(guest, { ready: message.ready });
      case 'remove': {
        if (guest.id !== this.host) throw refuse('notHost');
        const target = guests.find((g) => g.id === message.seat);
        if (!target || target === guest) throw refuse('noSuchSeat');
        return this.drop(target, 'removed');
      }
      case 'start':
        if (guest.id !== this.host) throw refuse('notHost');
        if (guests.length < MIN_PLAYERS) throw refuse('tooFewPlayers');
        if (guests.some((g) => !this.isReady(g))) throw refuse('notReady');
        return this.start();
    }
  }

  /** The Guest leaves the Room for good: their Guest token stops working. */
  private drop(guest: GuestRecord, reason: 'left' | 'removed'): Outgoing[] {
    this.set({ guests: this.current.guests.filter((g) => g !== guest) });
    this.online.delete(guest.id);
    return [{ to: { guest: guest.id }, message: { type: 'gone', reason } }, ...this.everybody()];
  }

  private start(): Outgoing[] {
    const guests = this.current.guests.map((g, i) => ({ ...g, player: `s${i}` }));
    const seats: SeatConfig[] = guests.map((g) => ({ id: g.player, name: g.name, color: g.color }));
    const config: GameConfig = { seed: this.deps.newSeed(), map: this.deps.map, seats };
    const state = setup(config);
    this.set({ guests, game: { state, record: { config, rulesVersion: state.rulesVersion, actions: [] }, turns: 0, log: [] } });
    return this.everybody();
  }

  private act(guest: GuestRecord | null, action: Action): Answer {
    const { game } = this.current;
    if (!game || !guest?.player) throw new Refusal({ type: 'error', code: 'noSeat' });
    const { player } = guest;
    const result = apply(game.state, player, action);
    if (!result.ok) throw new Refusal({ type: 'error', code: result.error.code });
    const { state, events } = result;
    const skipped = events.filter((e) => e.type === 'turnSkipped').length;
    const turnOver = game.state.phase !== 'choosingTickets'
      && (state.phase === 'ended' || skipped > 0 || state.players[state.current]!.id !== player);
    this.set({
      game: {
        state,
        record: { ...game.record, actions: [...game.record.actions, { player, action }] },
        turns: game.turns + (turnOver ? 1 + skipped : 0),
        log: [...game.log, ...events].slice(-LOG_LENGTH),
      },
    });
    return { guest: guest.id, out: this.everybody() };
  }

  /** The Game, if there is one, is over, and the same Guests are in the Lobby. */
  private backToLobby(): void {
    const { guests, game } = this.current;
    if (game) this.set({ game: null, guests: guests.map((g) => ({ ...g, player: null, ready: false })) });
  }

  /** What every Connection sees now: the Lobby, or each Player their own Game. */
  private everybody(): Outgoing[] {
    const { guests, game } = this.current;
    const out: Outgoing[] = guests.flatMap((g) => {
      const message = !game ? this.lobby(g.id) : g.player ? this.gameFor(game, g.player) : null;
      return message ? [{ to: { guest: g.id }, message }] : [];
    });
    return [...out, { to: 'watchers', message: this.forWatchers() }];
  }

  /** What a person who has not joined sees: the Lobby, or that a Game keeps the door closed. */
  private forWatchers(): ServerMessage {
    return this.open ? this.lobby(null) : { type: 'gone', reason: 'playing' };
  }

  private lobby(you: GuestId | null): ServerMessage {
    const { code, guests } = this.current;
    const lobby: LobbyState = {
      code,
      you,
      host: this.host ?? '',
      seats: guests.map((g) => ({ id: g.id, name: g.name, color: g.color, ready: this.isReady(g), connected: this.online.has(g.id) })),
      maxSeats: MAX_SEATS,
      minPlayers: MIN_PLAYERS,
      colors: PLAYER_COLORS,
    };
    return { type: 'lobby', ...lobby };
  }

  /** Everything one Player may see. Hidden information leaves the server only here, in `view` and `legal` (ADR-0001). */
  private gameFor({ state, turns, log }: RoomGame, you: PlayerId): GameMessage {
    const legal = legalActions(state, you);
    const seen = view(state, you);
    const onTurn = legal.length > 0 && state.phase !== 'choosingTickets' && seen.me.pendingTickets.length === 0;
    const isOnline = (id: PlayerId) => this.current.guests.some((g) => g.player === id && this.online.has(g.id));
    return {
      type: 'game',
      you,
      view: seen,
      seats: state.players.map(({ id, name, color }) => ({ id, name, color, connected: isOnline(id) })),
      log,
      turns,
      legal,
      why: onTurn ? whyNot(state, you, legal) : {},
      final: state.phase === 'ended' ? score(state) : null,
    };
  }

  private get ended(): boolean {
    return this.current.game?.state.phase === 'ended';
  }

  /** Somebody new may join: in the Lobby, or after a Game that every Player has walked away from. */
  private get open(): boolean {
    return !this.current.game || (this.ended && this.online.size === 0);
  }

  /** The earliest-joined Guest who is connected, so a Room never waits for a Host who is gone. */
  private get host(): GuestId | undefined {
    const { guests } = this.current;
    return (guests.find((g) => this.online.has(g.id)) ?? guests[0])?.id;
  }

  /** The Host is always Ready: starting the Game is their Ready. A Guest who is away is not, until they are back. */
  private isReady(guest: GuestRecord): boolean {
    return (guest.ready && this.online.has(guest.id)) || guest.id === this.host;
  }

  private change(guest: GuestRecord, patch: Partial<GuestRecord>): Outgoing[] {
    this.set({ guests: this.current.guests.map((g) => (g === guest ? { ...g, ...patch } : g)) });
    return this.everybody();
  }

  private set(patch: Partial<RoomState>): void {
    this.current = { ...this.current, ...patch };
  }
}

/** For each unclaimed Route this Player cannot claim now: what the Rules say when they try with no Train cards. */
function whyNot(state: GameState, player: PlayerId, legal: Action[]): Record<RouteId, RuleErrorCode> {
  const claimable = new Set(legal.map((a) => (a.type === 'claimRoute' ? a.routeId : '')));
  const why: Record<RouteId, RuleErrorCode> = {};
  for (const { id } of state.map.routes) {
    if (claimable.has(id) || state.claims[id] !== undefined) continue;
    const tried = apply(state, player, { type: 'claimRoute', routeId: id, cards: {} });
    if (!tried.ok) why[id] = tried.error.code;
  }
  return why;
}
