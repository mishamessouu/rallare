// STOP-GAP (issue #42): the Games of the online hot-seat mode, with no I/O.
// The server here is authoritative: it holds every Game state, runs the Rules
// interface through the hot-seat Host, and sends each Connection only its own
// Player view (ADR-0001). Delete this folder when the Rooms server
// (apps/server, #8 #20 #21) lands.
import { CARD_COLORS, REPLAYABLE_RULES_VERSIONS, RULES_VERSION, score, type Card, type Action, type GameConfig, type GameMap, type PlayerId, type RouteId, type RuleErrorCode, type SeatConfig } from '@rallare/engine';
import { Host } from '../src/host.js';
import { bestTry, paymentOptions, type Payment } from '../src/payment.js';
import type { ClientMessage, HostLinks, LegalNow, SeatError, SeatState } from './protocol.js';

export const MAX_GAMES = 50;
export const MAX_MESSAGE = 16 * 1024;
const LOG_LINES = 30;

/**
 * A Game record: enough to replay the Game to the same state. The setup
 * input, the rules version, and every accepted Action in order. The Seat
 * tokens ride along so a restart keeps every Seat link working.
 */
export interface GameRecord {
  id: string;
  hostToken: string;
  createdAt: string;
  config: GameConfig;
  rulesVersion: number;
  seats: { token: string; player: PlayerId }[];
  actions: { player: PlayerId; action: Action }[];
}

/** One open link from a browser to one Seat. */
export interface Connection {
  readonly player: PlayerId;
  send(text: string): void;
}

export interface GamesOptions {
  /** Called with the Game record after it is created and after every accepted Action. */
  save(record: GameRecord): void;
  maxGames?: number;
  /** A fresh unguessable token. */
  token?: () => string;
  /** The Seed of a new Game. Tests fix it; the default is a cryptographic random number. */
  seed?: () => number;
}

export class OnlineGame {
  readonly connections = new Set<Connection & { game: OnlineGame }>();

  constructor(readonly record: GameRecord, readonly host: Host) {}

  /** Turns played, as the Host counts them. */
  get turns(): number {
    return this.host.turns;
  }

  get ended(): boolean {
    return this.host.state.phase === 'ended';
  }

  player(token: string): PlayerId | undefined {
    return this.record.seats.find((s) => s.token === token)?.player;
  }

  /** Apply one Action and record it. Rule errors change nothing. */
  act(player: PlayerId, action: Action): { ok: true } | { ok: false; code: RuleErrorCode } {
    const result = this.host.act(player, action);
    if (!result.ok) return { ok: false, code: result.error.code };
    this.record.actions.push({ player, action });
    return { ok: true };
  }

  connected(player: PlayerId): boolean {
    for (const c of this.connections) if (c.player === player) return true;
    return false;
  }

  /** Everything one Player may see now. Built from `view`, `score`, and public facts only. */
  seatState(player: PlayerId): SeatState {
    const host = this.host;
    const state = host.state;
    const view = host.view(player);
    const scores = score(state);
    const starting = state.phase === 'choosingTickets';
    const rule = starting ? state.rules.startingTickets : state.rules.ticketDraw;
    return {
      type: 'state',
      you: player,
      // The Seed with the public engine gives every hand and the Deck order (#57): only after the end.
      ...(state.phase === 'ended' ? { seed: this.record.config.seed } : {}),
      view,
      seats: state.players.map((p) => ({ id: p.id, name: p.name, color: p.color, connected: this.connected(p.id) })),
      log: host.log.slice(-LOG_LINES),
      lines: Object.fromEntries(scores.map((s) => [s.player, s.longestLine])),
      completed: scores.find((s) => s.player === player)?.ticketsCompleted ?? [],
      keepAtLeast: Math.min(rule.keepAtLeast, view.me.pendingTickets.length),
      secondDraw: view.currentPlayer === player && state.drawsThisTurn > 0,
      turns: this.turns,
      legal: this.legal(player),
      final: state.phase === 'ended' ? scores : null,
    };
  }

  private legal(player: PlayerId): LegalNow | null {
    const host = this.host;
    const state = host.state;
    const view = host.view(player);
    if (state.phase === 'ended' || state.phase === 'choosingTickets') return null;
    if (view.currentPlayer !== player || view.me.pendingTickets.length > 0) return null;
    const payments: Record<RouteId, Payment[]> = {};
    const why: Record<RouteId, RuleErrorCode> = {};
    for (const route of state.map.routes) {
      if (state.claims[route.id]) continue;
      const options = paymentOptions(state, player, route);
      if (options.length > 0) {
        payments[route.id] = options;
      } else {
        const error = host.check(player, { type: 'claimRoute', routeId: route.id, cards: bestTry(state, player, route) });
        if (error) why[route.id] = error.code;
      }
    }
    return {
      drawTickets: host.allows(player, { type: 'drawTickets' }),
      deck: host.allows(player, { type: 'drawDeck' }),
      market: view.market.map((_, index) => host.allows(player, { type: 'drawMarket', index })),
      payments,
      why,
    };
  }

  links(): HostLinks {
    return {
      game: this.record.id,
      hostToken: this.record.hostToken,
      seats: this.record.seats.map((s) => {
        const seat = this.record.config.seats.find((c) => c.id === s.player)!;
        return { player: s.player, name: seat.name, color: seat.color, path: `play?seat=${s.token}`, connected: this.connected(s.player) };
      }),
    };
  }
}

export class Games {
  private readonly games = new Map<string, OnlineGame>();
  private readonly seatIndex = new Map<string, OnlineGame>();
  private readonly hostIndex = new Map<string, OnlineGame>();
  private readonly maxGames: number;
  private readonly token: () => string;
  private readonly seed: () => number;

  constructor(private readonly map: GameMap, private readonly options: GamesOptions) {
    this.maxGames = options.maxGames ?? MAX_GAMES;
    this.token = options.token ?? randomToken;
    this.seed = options.seed ?? randomSeed;
  }

  get size(): number {
    return this.games.size;
  }

  /**
   * Start a new Game for 2 to 4 Seats. The server chooses the Seed; a Seed in
   * the input is ignored. Returns a plain English error for the Host page on
   * bad input. `id` names the Game when the caller already chose
   * it, as the Cloudflare Worker does to address the Game's Durable Object.
   */
  create(input: unknown, id?: string): OnlineGame | { error: string } {
    const parsed = parseCreate(input);
    if ('error' in parsed) return parsed;
    if (!this.makeRoom()) return { error: 'This server holds too many Games. Try again later.' };
    const seats: SeatConfig[] = parsed.seats.map((s, i) => ({ id: `p${i + 1}`, name: s.name, color: s.color }));
    const seed = this.seed();
    const config: GameConfig = { seed, map: this.map, seats };
    let host: Host;
    try {
      host = new Host(this.map, seats, seed);
    } catch (e) {
      return { error: `The Game could not start: ${(e as Error).message}` };
    }
    const record: GameRecord = {
      id: id ?? this.token().slice(0, 12),
      hostToken: this.token(),
      createdAt: new Date().toISOString(),
      config,
      rulesVersion: RULES_VERSION,
      seats: seats.map((s) => ({ token: this.token(), player: s.id })),
      actions: [],
    };
    const game = new OnlineGame(record, host);
    this.add(game);
    this.options.save(record);
    return game;
  }

  /**
   * Replay a Game record to its Game state. Throws when the record does not
   * replay: a rules version not in REPLAYABLE_RULES_VERSIONS, or an Action
   * this engine refuses.
   */
  restore(record: GameRecord): OnlineGame {
    if (!REPLAYABLE_RULES_VERSIONS.includes(record.rulesVersion)) {
      throw new Error(`Game ${record.id} has rules version ${record.rulesVersion}; this engine replays rules versions ${REPLAYABLE_RULES_VERSIONS.join(', ')}`);
    }
    const { map, seats, seed } = record.config;
    const game = new OnlineGame({ ...record, actions: [] }, new Host(map, seats, seed));
    for (const [i, entry] of record.actions.entries()) {
      const result = game.act(entry.player, entry.action);
      if (!result.ok) throw new Error(`Game ${record.id}: Action ${i} no longer replays (${result.code})`);
    }
    this.add(game);
    return game;
  }

  bySeat(token: string): OnlineGame | undefined {
    return this.seatIndex.get(token);
  }

  byHost(token: string): OnlineGame | undefined {
    return this.hostIndex.get(token);
  }

  /** Open a Connection for a Seat link token, and send it the current state. Null for an unknown token. */
  connect(token: string, send: (text: string) => void): (Connection & { game: OnlineGame }) | null {
    const game = this.bySeat(token);
    const player = game?.player(token);
    if (!game || !player) return null;
    const connection = { player, send, game };
    game.connections.add(connection);
    this.broadcast(game);
    return connection;
  }

  disconnect(connection: Connection & { game: OnlineGame }): void {
    if (connection.game.connections.delete(connection)) this.broadcast(connection.game);
  }

  /** One message from a Connection. Malformed or oversized messages are ignored. */
  receive(connection: Connection & { game: OnlineGame }, text: string): void {
    if (text.length > MAX_MESSAGE) return;
    let message: ClientMessage;
    try {
      message = JSON.parse(text) as ClientMessage;
    } catch {
      return;
    }
    const action = message && typeof message === 'object' && message.type === 'act' ? parseAction(message.action) : null;
    if (!action) return reply(connection, { type: 'error', code: 'badMessage' });
    const game = connection.game;
    let result: ReturnType<OnlineGame['act']>;
    try {
      result = game.act(connection.player, action);
    } catch {
      return reply(connection, { type: 'error', code: 'badMessage' });
    }
    if (!result.ok) return reply(connection, { type: 'error', code: result.code });
    this.options.save(game.record);
    this.broadcast(game);
  }

  /** Send every Connection of this Game its own Player's state. */
  broadcast(game: OnlineGame): void {
    const texts = new Map<PlayerId, string>();
    for (const c of game.connections) {
      let text = texts.get(c.player);
      if (text === undefined) {
        text = JSON.stringify(game.seatState(c.player));
        texts.set(c.player, text);
      }
      c.send(text);
    }
  }

  private add(game: OnlineGame): void {
    this.games.set(game.record.id, game);
    this.hostIndex.set(game.record.hostToken, game);
    for (const s of game.record.seats) this.seatIndex.set(s.token, game);
  }

  /** Make space for one more Game: drop the oldest ended Game from memory if needed. Its record stays on disk. */
  private makeRoom(): boolean {
    if (this.games.size < this.maxGames) return true;
    const oldest = [...this.games.values()].filter((g) => g.ended && g.connections.size === 0)
      .sort((a, b) => a.record.createdAt.localeCompare(b.record.createdAt))[0];
    if (!oldest) return false;
    this.games.delete(oldest.record.id);
    this.hostIndex.delete(oldest.record.hostToken);
    for (const s of oldest.record.seats) this.seatIndex.delete(s.token);
    return true;
  }
}

function reply(connection: Connection, message: SeatError): void {
  connection.send(JSON.stringify(message));
}

function randomToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** A Seed nobody can choose or guess: 32 random bits, all the engine's generator uses. */
function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}

const CARDS: Card[] = [...CARD_COLORS, 'wild'];
const COLOR = /^#[0-9a-fA-F]{6}$/;

function parseCreate(input: unknown): { seats: { name: string; color: string }[] } | { error: string } {
  const body = input as { seats?: unknown } | null;
  if (!body || typeof body !== 'object' || !Array.isArray(body.seats)) return { error: 'Send the Seats.' };
  if (body.seats.length < 2 || body.seats.length > 4) return { error: 'Choose 2 to 4 Players.' };
  const seats: { name: string; color: string }[] = [];
  for (const [i, s] of (body.seats as unknown[]).entries()) {
    const seat = s as { name?: unknown; color?: unknown } | null;
    const name = typeof seat?.name === 'string' ? seat.name.trim().slice(0, 14) : '';
    const color = typeof seat?.color === 'string' ? seat.color : '';
    if (!COLOR.test(color)) return { error: 'Each Player needs a colour.' };
    seats.push({ name: name || `Player ${i + 1}`, color });
  }
  if (new Set(seats.map((s) => s.color)).size !== seats.length) return { error: 'Each Player needs a different colour.' };
  return { seats };
}

/** The shape of an Action, checked before it reaches `apply`. The Rules still decide if it is legal. */
function parseAction(input: unknown): Action | null {
  const a = input as Record<string, unknown> | null;
  if (!a || typeof a !== 'object') return null;
  switch (a.type) {
    case 'drawDeck': return { type: 'drawDeck' };
    case 'drawTickets': return { type: 'drawTickets' };
    case 'drawMarket':
      return Number.isSafeInteger(a.index) ? { type: 'drawMarket', index: a.index as number } : null;
    case 'keepTickets':
      return Array.isArray(a.ticketIds) && a.ticketIds.length <= 10 && a.ticketIds.every((t) => typeof t === 'string')
        ? { type: 'keepTickets', ticketIds: a.ticketIds as string[] } : null;
    case 'claimRoute': {
      const cards = a.cards as Record<string, unknown> | null;
      if (typeof a.routeId !== 'string' || !cards || typeof cards !== 'object' || Array.isArray(cards)) return null;
      const clean: Record<string, number> = {};
      for (const [k, v] of Object.entries(cards)) {
        if (!(CARDS as string[]).includes(k)) return null;
        if (!Number.isSafeInteger(v) || (v as number) < 0) return null;
        clean[k] = v as number;
      }
      return { type: 'claimRoute', routeId: a.routeId, cards: clean };
    }
    default: return null;
  }
}
