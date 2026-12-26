// STOP-GAP (issue #42): the Game of an online Room, with no I/O. The server
// here is authoritative: it holds every Game state, runs the Rules interface
// through the hot-seat Host, and sends each Connection only its own Player
// view (ADR-0001). The Lobby around it is in `rooms.ts`. Delete this folder
// when the Rooms server (apps/server, #8 #20 #21) lands.
import { CARD_COLORS, REPLAYABLE_RULES_VERSIONS, RULES_VERSION, score, type Card, type Action, type GameConfig, type GameMap, type PlayerId, type RouteId, type RuleErrorCode, type SeatConfig } from '@rallare/engine';
import { Host } from '../../client/src/local/host.js';
import { bestTry, paymentOptions } from '../../client/src/local/payment.js';
import type { Payment } from '../../client/src/table-state.js';
import type { LegalNow, SeatError, SeatState } from './protocol.js';

export const MAX_MESSAGE = 16 * 1024;
const LOG_LINES = 30;

/**
 * A Game record: enough to replay the Game to the same state. The setup
 * input, the rules version, and every accepted Action in order. Its Room
 * keeps which Guest plays which Player.
 */
export interface GameRecord {
  id: string;
  createdAt: string;
  config: GameConfig;
  rulesVersion: number;
  actions: { player: PlayerId; action: Action }[];
}

/** One open link from a browser to one Seat. */
export interface Connection {
  readonly player: PlayerId;
  send(text: string): void;
}

export class OnlineGame {
  readonly connections = new Set<Connection>();

  constructor(readonly record: GameRecord, readonly host: Host) {}

  /** Turns played, as the Host counts them. */
  get turns(): number {
    return this.host.turns;
  }

  get ended(): boolean {
    return this.host.state.phase === 'ended';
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
}

/** Start a new Game. Throws when the engine refuses the setup. */
export function newGame(id: string, map: GameMap, seats: SeatConfig[], seed: number, createdAt: string): OnlineGame {
  const config: GameConfig = { seed, map, seats };
  const record: GameRecord = { id, createdAt, config, rulesVersion: RULES_VERSION, actions: [] };
  return new OnlineGame(record, new Host(map, seats, seed));
}

/**
 * Replay a Game record to its Game state. Throws when the record does not
 * replay: a rules version not in REPLAYABLE_RULES_VERSIONS, or an Action
 * this engine refuses.
 */
export function replay(record: GameRecord): OnlineGame {
  if (!REPLAYABLE_RULES_VERSIONS.includes(record.rulesVersion)) {
    throw new Error(`Game ${record.id} has rules version ${record.rulesVersion}; this engine replays rules versions ${REPLAYABLE_RULES_VERSIONS.join(', ')}`);
  }
  const { map, seats, seed } = record.config;
  const game = new OnlineGame({ ...record, actions: [] }, new Host(map, seats, seed));
  for (const [i, entry] of record.actions.entries()) {
    const result = game.act(entry.player, entry.action);
    if (!result.ok) throw new Error(`Game ${record.id}: Action ${i} no longer replays (${result.code})`);
  }
  return game;
}

/**
 * One message from a Connection that plays in this Game. Rule errors go to
 * the sender only. Returns true when the Game changed: save and broadcast.
 */
export function playAction(game: OnlineGame, connection: Connection, input: unknown): boolean {
  const action = parseAction(input);
  if (!action) { reply(connection, { type: 'error', code: 'badMessage' }); return false; }
  let result: ReturnType<OnlineGame['act']>;
  try {
    result = game.act(connection.player, action);
  } catch {
    reply(connection, { type: 'error', code: 'badMessage' });
    return false;
  }
  if (!result.ok) { reply(connection, { type: 'error', code: result.code }); return false; }
  return true;
}

/** Send every Connection of this Game its own Player's state. */
export function broadcast(game: OnlineGame): void {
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

function reply(connection: Connection, message: SeatError): void {
  connection.send(JSON.stringify(message));
}

const CARDS: Card[] = [...CARD_COLORS, 'wild'];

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
