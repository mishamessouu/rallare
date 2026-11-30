// Test helpers for the online Rooms (issues #42, #58): fake Connections that
// keep every message they receive, a Room on a store, and a simple Player
// that plays a whole Game only from its own messages. Delete with
// apps/hotseat/online when the Rooms server lands.
import type { Action, PlayerId } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import type { ClientMessage, LobbyState, SeatState, ServerMessage, Welcome } from '../online/protocol.js';
import { Room, type RoomConnection, type RoomRecord, type RoomStore } from '../online/rooms.js';

export const CODE = 'ABCDEF';
/** A Seed with ten digits, so its text cannot appear in a message by chance. */
export const SEED = 3_141_592_653;

/** Keeps the Room record as JSON, as a file or a SQLite row would. */
export class MemoryStore implements RoomStore {
  text: string | null = null;
  writes = 0;

  load(): RoomRecord | null {
    return this.text ? JSON.parse(this.text) as RoomRecord : null;
  }

  save(record: RoomRecord): void {
    this.text = JSON.stringify(record);
    this.writes++;
  }
}

export interface Conn extends RoomConnection {
  name: string;
  inbox: ServerMessage[];
  /** Every text this Connection received, as sent. */
  raw: string[];
  closed: boolean;
}

export function conn(name: string): Conn {
  const c: Conn = {
    name, hello: false, guest: null, inbox: [], raw: [], closed: false,
    send: (text) => { if (c.closed) throw new Error(`${name}: send after close`); c.raw.push(text); c.inbox.push(JSON.parse(text) as ServerMessage); },
    close: () => { c.closed = true; },
  };
  return c;
}

/** One Room and its open Connections, as the Durable Object or the Node server holds them. */
export class Table {
  room: Room;
  open: Conn[] = [];
  /** Every Connection ever opened, closed ones too. */
  all: Conn[] = [];
  tokens = new Map<string, string>();

  /** `seed` fixes the Seed of every Game; null keeps the server's own crypto Seed. */
  constructor(readonly store: RoomStore = new MemoryStore(), readonly seed: number | null = SEED) {
    this.room = this.newRoom(store);
  }

  private newRoom(store: RoomStore): Room {
    const seed = this.seed;
    return new Room(store, seed === null ? {} : { seed: () => seed });
  }

  /** The Durable Object hibernates and wakes: a new Room on the same storage, the same open Connections. */
  wake(store: RoomStore = this.store): void {
    this.room = this.newRoom(store);
  }

  /** The Guest token the server gave this Guest. */
  token(name: string): string {
    const token = this.tokens.get(name);
    if (!token) throw new Error(`no token for ${name}`);
    return token;
  }

  connect(name: string): Conn {
    const c = conn(name);
    this.open.push(c);
    this.all.push(c);
    return c;
  }

  say(c: Conn, message: ClientMessage | string): void {
    this.room.receive(c, this.open, typeof message === 'string' ? message : JSON.stringify(message));
    this.open = this.open.filter((x) => !x.closed);
  }

  drop(c: Conn): void {
    c.closed = true;
    this.open = this.open.filter((x) => x !== c);
    this.room.changed(this.open);
  }

  /** Create the Room with its Host, connected and said hello. */
  create(name = 'Ada'): Conn {
    const created = this.room.create(CODE, { name });
    if ('error' in created) throw new Error(created.error);
    this.tokens.set(name, created.token);
    const c = this.connect(name);
    this.say(c, { type: 'hello', token: created.token });
    return c;
  }

  /** A friend opens the Join link, says hello, and joins with a name. */
  join(name: string): Conn {
    const c = this.connect(name);
    this.say(c, { type: 'hello' });
    this.say(c, { type: 'join', name });
    const welcome = c.inbox.find((m): m is Welcome => m.type === 'welcome');
    if (welcome) this.tokens.set(name, welcome.token);
    return c;
  }

  /** Every Guest but the Host says Ready, and the Host starts. */
  startGame(host: Conn): void {
    for (const c of this.open) if (c !== host && c.guest) this.say(c, { type: 'ready', ready: true });
    this.say(host, { type: 'start' });
  }

  act(c: Conn, action: Action): void {
    this.say(c, { type: 'act', action });
  }

  seated(): Conn[] {
    return this.open.filter((c) => c.guest !== null);
  }

  /** One step of a simple Player, chosen only from what each Connection's own messages say. */
  step(n: number): boolean {
    const seats = this.seated();
    const choosing = seats.find((c) => lastState(c)?.view.me.pendingTickets.length);
    if (choosing) {
      this.act(choosing, { type: 'keepTickets', ticketIds: lastState(choosing)!.view.me.pendingTickets });
      return true;
    }
    const current = seats.find((c) => lastState(c)?.legal);
    if (!current) return false;
    const state = lastState(current)!;
    const legal = state.legal!;
    const routes = Object.keys(legal.payments);
    const market = legal.market.findIndex((ok) => ok);
    if (state.secondDraw) this.act(current, legal.deck ? { type: 'drawDeck' } : { type: 'drawMarket', index: market });
    else if (routes.length > 0 && n % 3 !== 0) this.act(current, { type: 'claimRoute', routeId: routes[0]!, cards: legal.payments[routes[0]!]![0]!.cards });
    else if (legal.drawTickets && n % 29 === 0) this.act(current, { type: 'drawTickets' });
    else if (legal.deck) this.act(current, { type: 'drawDeck' });
    else if (market >= 0) this.act(current, { type: 'drawMarket', index: market });
    else if (routes.length > 0) this.act(current, { type: 'claimRoute', routeId: routes[0]!, cards: legal.payments[routes[0]!]![0]!.cards });
    else return false;
    return true;
  }

  /** Play until the Game ends. `between` runs before every step. */
  playToEnd(between?: (n: number) => void): number {
    let n = 0;
    while (this.room.status === 'playing' && n < 5000) {
      between?.(n);
      if (!this.step(n)) break;
      n++;
    }
    return n;
  }
}

export function lastState(c: Conn): SeatState | undefined {
  return c.inbox.filter((m): m is SeatState => m.type === 'state').at(-1);
}

export function lastLobby(c: Conn): LobbyState | undefined {
  return c.inbox.filter((m): m is LobbyState => m.type === 'lobby').at(-1);
}

export function last(c: Conn): ServerMessage | undefined {
  return c.inbox.at(-1);
}

const TICKET_IDS = new Set(US_MAP.tickets.map((t) => t.id));
const HIDDEN_KEYS = new Set(['deck', 'discard', 'rng', 'ticketPile', 'hand', 'tickets', 'pendingTickets', 'seed']);

/** Every place in a message where hidden information could sit, except this Player's own. The Seed is hidden until the end (#57). */
export function leaks(message: ServerMessage, seed = SEED): string[] {
  if (message.type === 'state' && message.final) return [];
  const found: string[] = [];
  if (JSON.stringify(message).includes(String(seed))) found.push(`the Seed ${seed}`);
  if (message.type !== 'state') return found;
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

export function playerOf(c: Conn): PlayerId | undefined {
  return lastState(c)?.you;
}
