// STOP-GAP (issue #42): the message shapes of the online hot-seat mode.
// Delete this folder when the Rooms server (apps/server, #8 #20 #21) lands;
// its own protocol goes in apps/server/PROTOCOL.md.
import type { Action, FinalScore, PlayerId, PlayerView, RouteId, RuleErrorCode, TicketId } from '@rallare/engine';
import type { LogLine } from '../../client/src/table-state.js';
import type { Payment } from '../../client/src/table-state.js';

/** What the Board may do now. Every entry is one `apply` accepted on the server. Null when it is not this Player's Turn. */
export interface LegalNow {
  drawTickets: boolean;
  deck: boolean;
  /** One entry per Market card. */
  market: boolean[];
  /** The Routes this Player can claim now, with each accepted payment, best first. */
  payments: Record<RouteId, Payment[]>;
  /** For each other unclaimed Route: the Rule error `apply` gives for the closest payment. */
  why: Record<RouteId, RuleErrorCode>;
}

/** Server to one Connection: everything this Player may see. Sent after every accepted Action. */
export interface SeatState {
  type: 'state';
  you: PlayerId;
  /** Only once the Game has ended: with the public engine, the Seed gives every hand and the Deck order. */
  seed?: number;
  view: PlayerView;
  /** Seat order, public facts only. */
  seats: { id: PlayerId; name: string; color: string; connected: boolean }[];
  log: LogLine[];
  /** Longest line of every Player: public, it comes from the claimed Routes. */
  lines: Record<PlayerId, number>;
  /** This Player's completed Destination tickets so far. */
  completed: TicketId[];
  /** How many of the pending Destination tickets this Player must keep. */
  keepAtLeast: number;
  /** True after the first Train card of this Player's Turn. */
  secondDraw: boolean;
  turns: number;
  legal: LegalNow | null;
  /** The Final score, only once the Game has ended. */
  final: FinalScore[] | null;
}

/** Server to one Connection: the Action it sent was refused. Only the sender gets it. */
export interface SeatError {
  type: 'error';
  code: RuleErrorCode | 'badMessage' | 'noSeat';
}

/** One Seat in the Lobby. Public facts only: never a Guest token. */
export interface LobbySeat {
  /** The Guest id. Public, and not a secret: it cannot bring anybody back to a Seat. */
  id: string;
  name: string;
  color: string;
  ready: boolean;
  connected: boolean;
}

/** Server to every Connection of a Room in the Lobby: who sits where. Sent after every change. */
export interface LobbyState {
  type: 'lobby';
  code: string;
  /** This Connection's own Guest id, or null for a person who has not joined. */
  you: string | null;
  /** The Host's Guest id. */
  host: string;
  /** In Seat order. The Game gives Players in this order. */
  seats: LobbySeat[];
  maxSeats: number;
  minPlayers: number;
  /** Every colour a Guest may choose, taken or free. */
  colors: string[];
}

/** Server to the one Connection that joined: its secret Guest token. Nobody else receives it. */
export interface Welcome {
  type: 'welcome';
  you: string;
  token: string;
}

export type LobbyErrorCode =
  | 'badName' | 'colorTaken' | 'badColor' | 'roomFull' | 'notHost' | 'notReady'
  | 'tooFewPlayers' | 'wrongStatus' | 'alreadyJoined' | 'notJoined' | 'noSuchSeat' | 'hostCannotLeave';

/** Server to one Connection: its Lobby request was refused. Nothing changed. */
export interface LobbyError {
  type: 'lobbyError';
  code: LobbyErrorCode;
}

/**
 * Server to one Connection, just before the server closes it. `playing`: a
 * Game runs and this person has no Seat in it. `noRoom`: no Room has this
 * Room code. `removed`: the Host removed this Guest's Seat. `left`: this Guest
 * left the Room.
 */
export interface Gone {
  type: 'gone';
  reason: 'playing' | 'noRoom' | 'removed' | 'left';
}

export type ServerMessage = SeatState | SeatError | LobbyState | Welcome | LobbyError | Gone;

/** Client to server. `hello` comes first on every Connection, with the Guest token if the browser has one. */
export type ClientMessage =
  | { type: 'act'; action: Action }
  | { type: 'hello'; token?: string }
  | { type: 'join'; name: string }
  | { type: 'name'; name: string }
  | { type: 'color'; color: string }
  | { type: 'ready'; ready: boolean }
  | { type: 'remove'; seat: string }
  | { type: 'leave' }
  | { type: 'start' }
  | { type: 'again' };

/** What the front page gets back when it creates a Room. The token is the Host's own Guest token. */
export interface Created {
  code: string;
  token: string;
}
