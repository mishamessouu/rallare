// The messages between a client and the Room server (Rooms context). The
// words follow apps/server/GLOSSARY.md. PROTOCOL.md says when each message is
// sent; this file is the source of truth for its shape. The Lobby shapes are
// the ones every screen reads (apps/client/src/table-state.ts).
import type { Action, FinalScore, GameEvent, PlayerId, PlayerView, RouteId, RuleErrorCode } from '@rallare/engine';
import type { GoneReason, LobbyErrorCode, LobbyRequest, LobbyState, SeatProblem, SeatState } from '../../client/src/table-state.js';

/** The version in `welcome`. A change that an old page cannot read raises it. */
export const PROTOCOL_VERSION = 2;

/** The longest name, in characters. */
export const NAME_MAX = 20;
export const MIN_PLAYERS = 2;
export const MAX_SEATS = 4;
/** The colours a Guest may choose. None of them looks like a Train card colour. */
export const PLAYER_COLORS = ['#0a7d7a', '#ff8fc4', '#8b5a2b', '#8cc63f', '#2e3856'];

/** A heartbeat. The runtime answers PING with PONG without waking the Room; the text must be exact. */
export const PING = '{"type":"ping"}';
export const PONG = '{"type":"pong"}';

/** The longest client message, in UTF-16 code units. The longest honest one is far below it. */
const MESSAGE_MAX = 1024;

// ---- HTTP ----

/** The answer to `POST /rooms`: the new Room, and the Host's own secret Guest token. */
export interface Created {
  code: string;
  token: string;
}
export interface HttpError {
  error: 'badName' | 'busy' | 'notFound' | 'serverError';
}

// ---- Client to server ----

export type ClientMessage =
  | { type: 'hello'; token?: string }
  | LobbyRequest
  | { type: 'action'; action: Action }
  /** Nothing has come for a while: look for Connections that died without a word. */
  | { type: 'check' };

// ---- Server to client ----

/** The Game as one Player sees it. Always the whole picture, so a lost message never matters. */
export interface GameMessage {
  type: 'game';
  you: PlayerId;
  view: PlayerView;
  /** Seat order. */
  seats: SeatState['seats'];
  /** The last Game events, oldest first. */
  log: GameEvent[];
  /** Turns played so far. */
  turns: number;
  /** Every Action this Player may send now. */
  legal: Action[];
  /** On this Player's Turn: why each Route that `legal` leaves out cannot be claimed. */
  why: Record<RouteId, RuleErrorCode>;
  /** The Final score, only once the Game has ended. */
  final: FinalScore[] | null;
}

export type ServerMessage =
  | { type: 'welcome'; protocol: number }
  | { type: 'joined'; token: string }
  | ({ type: 'lobby' } & LobbyState)
  | GameMessage
  | { type: 'gone'; reason: GoneReason }
  | { type: 'lobbyError'; code: LobbyErrorCode }
  | { type: 'error'; code: Exclude<SeatProblem, 'notConnected'> };

/**
 * One message from a Connection, or null when it is not one. It checks the
 * shape of Rooms' own messages only: the Rules refuse a malformed Action.
 */
export function parseClientMessage(frame: unknown): ClientMessage | null {
  if (typeof frame !== 'string' || frame.length > MESSAGE_MAX) return null;
  let m: Record<string, unknown> | null;
  try {
    m = JSON.parse(frame) as typeof m;
  } catch {
    return null;
  }
  if (typeof m !== 'object' || m === null) return null;
  switch (m.type) {
    case 'hello': return typeof m.token === 'string' ? { type: 'hello', token: m.token } : { type: 'hello' };
    case 'join':
    case 'name': return typeof m.name === 'string' ? { type: m.type, name: m.name } : null;
    case 'color': return typeof m.color === 'string' ? { type: 'color', color: m.color } : null;
    case 'ready': return typeof m.ready === 'boolean' ? { type: 'ready', ready: m.ready } : null;
    case 'remove': return typeof m.seat === 'string' ? { type: 'remove', seat: m.seat } : null;
    case 'leave':
    case 'start':
    case 'again':
    case 'check': return { type: m.type };
    case 'action': return { type: 'action', action: m.action as Action };
    default: return null;
  }
}
