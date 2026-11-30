// STOP-GAP (issue #42): the message shapes of the online hot-seat mode.
// Delete this folder when the Rooms server (apps/server, #8 #20 #21) lands;
// its own protocol goes in apps/server/PROTOCOL.md.
import type { Action, FinalScore, PlayerId, PlayerView, RouteId, RuleErrorCode, TicketId } from '@rallare/engine';
import type { LogLine } from '../src/host.js';
import type { Payment } from '../src/payment.js';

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

export type ServerMessage = SeatState | SeatError;

/** Client to server. */
export type ClientMessage = { type: 'act'; action: Action };

/** What the Host page gets back when it creates a Game. */
export interface HostLinks {
  game: string;
  hostToken: string;
  seats: { player: PlayerId; name: string; color: string; path: string; connected: boolean }[];
}
