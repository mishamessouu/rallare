// What the Board draws, and what it can ask for. Every screen reads these
// shapes and nothing else, so it does not matter where they come from: the
// Room server (`room.ts`) or a Game in this browser (`local/local-room.ts`,
// used by the tutorial and the sandbox).
import type { Action, CardColor, FinalScore, Hand, PlayerId, PlayerView, RouteId, RuleErrorCode, TicketId } from '@rallare/engine';

/** One way to pay for a Route that the Rules accept now. */
export interface Payment {
  /** The one colour paid, or null for a payment of Wild cards only. */
  color: CardColor | null;
  colorCount: number;
  wild: number;
  cards: Partial<Hand>;
}

/** One line of the log. `player` is null when no Player did it. */
export interface LogLine {
  player: PlayerId | null;
  text: string;
}

/** What this Player may do now. Null on `SeatState` when it is not their Turn. */
export interface LegalNow {
  drawTickets: boolean;
  deck: boolean;
  /** One entry per Market card. */
  market: boolean[];
  /** The Routes this Player can claim now, with each accepted payment, best first. */
  payments: Record<RouteId, Payment[]>;
  /** For each other unclaimed Route: why it cannot be claimed. */
  why: Record<RouteId, RuleErrorCode>;
}

/** The table as one Player sees it. */
export interface SeatState {
  you: PlayerId;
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
  /** True when another Player has been away for a minute: this Player may end the Game with `RoomLink.endGame`. */
  canEnd?: boolean;
}

export interface LobbySeat {
  id: string;
  name: string;
  /** A hex colour from `LobbyState.colors`. */
  color: string;
  ready: boolean;
  connected: boolean;
}

export interface LobbyState {
  code: string;
  /** This browser's own Guest id, or null for a person who has not joined. */
  you: string | null;
  host: string;
  seats: LobbySeat[];
  maxSeats: number;
  minPlayers: number;
  /** Every colour a Guest may choose, taken or free. */
  colors: string[];
}

export type LobbyErrorCode =
  | 'badName' | 'colorTaken' | 'badColor' | 'roomFull' | 'notHost' | 'notReady'
  | 'tooFewPlayers' | 'wrongStatus' | 'alreadyJoined' | 'notJoined' | 'noSuchSeat';

/** Why this browser is not in the Room any more. */
export type GoneReason = 'playing' | 'noRoom' | 'removed' | 'left';

export type LobbyRequest =
  | { type: 'join'; name: string }
  | { type: 'name'; name: string }
  | { type: 'color'; color: string }
  | { type: 'ready'; ready: boolean }
  | { type: 'remove'; seat: string }
  | { type: 'leave' }
  | { type: 'start' }
  | { type: 'again' };

export type SeatProblem = RuleErrorCode | 'badMessage' | 'noSeat' | 'notConnected';

export interface RoomSnapshot {
  code: string | null;
  lobby: LobbyState | null;
  lobbyError: LobbyErrorCode | null;
  gone: GoneReason | null;
  state: SeatState | null;
  online: boolean;
  attempts: number;
  /** The last refusal, until the next Action or the next Turn. */
  problem: SeatProblem | null;
  /** Counts changes from the server, so a test can wait for the answer to a click. */
  version: number;
}

/** Everything a screen needs from a Room. The Board sends Actions through it and decides no rule. */
export interface RoomLink {
  readonly current: RoomSnapshot;
  subscribe(listener: () => void): () => void;
  /** False when the Action did not go out, for example because another one still waits for its answer. */
  send(action: Action): boolean;
  sendLobby(message: LobbyRequest): void;
  playAgain(): void;
  backToLobby(): void;
  /** Ends a Game that waits for a Player who is away. Everybody goes back to the Lobby of the same Room. */
  endGame?(): void;
  /** Show a refusal the Board found itself. */
  refuse(problem: SeatProblem | null): void;
}
