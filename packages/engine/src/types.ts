// Types shared by the engine, the server, and the client.
// The words follow the Rules glossary (../GLOSSARY.md). The engine-core issue may refine these types;
// change them in a pull request and say why.

export const CARD_COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'black', 'white'] as const;
export type CardColor = (typeof CARD_COLORS)[number];
/** A train card. 'wild' counts as any colour. */
export type Card = CardColor | 'wild';
/** 'grey' routes take cards of any one colour. */
export type RouteColor = CardColor | 'grey';

export type CityId = string;
export type RouteId = string;
export type TicketId = string;
export type PlayerId = string;

// ---- Map (pure data, see packages/maps) ----

export interface City {
  id: CityId;
  name: string;
  lon: number;
  lat: number;
}

export interface Route {
  id: RouteId;
  a: CityId;
  b: CityId;
  /** Number of slots, 1 to 6. */
  length: number;
  color: RouteColor;
  /** The other route of a double route, if any. */
  parallel?: RouteId;
}

export interface DestinationTicket {
  id: TicketId;
  a: CityId;
  b: CityId;
  points: number;
}

export interface GameMap {
  id: string;
  name: string;
  cities: City[];
  routes: Route[];
  tickets: DestinationTicket[];
}

// ---- Config ----

export interface RulesConfig {
  trainPieces: number;
  cardsPerColor: number;
  wildCards: number;
  startingHand: number;
  marketSize: number;
  /** Wild cards in the market that force a new market. */
  marketWildLimit: number;
  startingTickets: { draw: number; keepAtLeast: number };
  ticketDraw: { draw: number; keepAtLeast: number };
  /** The final round starts when a player ends a turn with this many pieces or fewer. */
  finalRoundAt: number;
  longestLineBonus: number;
  /** Points by route length: routePoints[length]. */
  routePoints: Record<number, number>;
}

export interface SeatConfig {
  id: PlayerId;
  name: string;
  color: string;
}

/**
 * What starts a Game's randomness. A real Game takes 128 random bits from a
 * cryptographic source, written as 32 lowercase hex digits, so nobody can
 * work the Seed out from their own cards. A whole number is for tests, the
 * tutorial and old Game records only: a Player could try them all.
 */
export type Seed = string | number;

/** State of the seeded random generator: four 32-bit words, or one word for a number Seed. */
export type RngState = number | [number, number, number, number];

export interface GameConfig {
  seed: Seed;
  map: GameMap;
  seats: SeatConfig[];
  rules?: Partial<RulesConfig>;
}

// ---- State ----

export type Hand = Record<Card, number>;

export interface PlayerState {
  id: PlayerId;
  name: string;
  color: string;
  trainPieces: number;
  hand: Hand;
  tickets: TicketId[];
  /** Tickets drawn but not yet kept or returned. */
  pendingTickets: TicketId[];
  routeScore: number;
}

export type Phase = 'choosingTickets' | 'playing' | 'finalRound' | 'ended';

export interface GameState {
  /** RULES_VERSION of the engine that set up this Game. Part of the Game record. */
  rulesVersion: number;
  map: GameMap;
  rules: RulesConfig;
  /** State of the seeded random generator. The only source of randomness. */
  rng: RngState;
  phase: Phase;
  players: PlayerState[];
  /** Index into players of whose turn it is. */
  current: number;
  /** The face-down Train cards. deck[0] is the top. */
  deck: Card[];
  discard: Card[];
  market: Card[];
  /** ticketPile[0] is the top. Returned Destination tickets go on the end. */
  ticketPile: TicketId[];
  claims: Record<RouteId, PlayerId>;
  /** Cards drawn so far this turn (0 or 1) when a draw is in progress. */
  drawsThisTurn: number;
  /** Turns left in the final round: null before it starts, 0 once the Game ends in it. */
  finalTurnsLeft: number | null;
}

// ---- Actions and results ----

export type Action =
  | { type: 'keepTickets'; ticketIds: TicketId[] }
  | { type: 'drawMarket'; index: number }
  | { type: 'drawDeck' }
  | { type: 'claimRoute'; routeId: RouteId; cards: Partial<Hand> }
  | { type: 'drawTickets' };

/** What just happened. Every Player sees every Game event, so none holds hidden information. */
export type GameEvent =
  | { type: 'cardDrawn'; player: PlayerId; card: Card; from: 'market' }
  | { type: 'cardDrawn'; player: PlayerId; card: 'hidden'; from: 'deck' }
  /** The Market showed too many Wild cards and was dealt again. Once for each Action, however many times it took. */
  | { type: 'marketReset' }
  | { type: 'routeClaimed'; player: PlayerId; routeId: RouteId; points: number }
  | { type: 'ticketsDrawn'; player: PlayerId; count: number }
  | { type: 'ticketsKept'; player: PlayerId; count: number }
  | { type: 'finalRoundStarted'; by: PlayerId }
  /** The Player had no legal Action, so their Turn passed. */
  | { type: 'turnSkipped'; player: PlayerId }
  | { type: 'gameEnded' };

/**
 * Why an Action is illegal. The Board shows `code` in the Player's language,
 * so add a new code for each new reason and never parse `message`.
 * `message` is plain English for logs and tests.
 */
export type RuleErrorCode =
  | 'unknownPlayer'
  | 'gameEnded'
  | 'invalidAction'
  | 'notYourTurn'
  | 'wrongPhase'
  // Destination tickets (issue #5)
  | 'ticketsPending'
  | 'noPendingTickets'
  | 'ticketNotPending'
  | 'duplicateTicket'
  | 'tooFewTicketsKept'
  | 'noTicketsLeft'
  // Train card draws (issue #3)
  | 'drawInProgress'
  | 'deckEmpty'
  | 'noSuchMarketCard'
  | 'wildAsSecondCard'
  // Claiming a Route (issue #4)
  | 'noSuchRoute'
  | 'routeAlreadyClaimed'
  | 'doubleRouteOwned'
  | 'doubleRouteClosed'
  | 'notEnoughTrainPieces'
  | 'invalidCards'
  | 'wrongCardCount'
  | 'wrongCardColor'
  | 'cardsNotInHand';

export interface RuleError {
  code: RuleErrorCode;
  message: string;
}

export type ApplyResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; error: RuleError };

export interface OpponentView {
  id: PlayerId;
  name: string;
  color: string;
  trainPieces: number;
  handSize: number;
  /** Destination tickets kept. */
  ticketCount: number;
  /** Destination tickets drawn and not yet kept or returned. */
  pendingTicketCount: number;
  routeScore: number;
}

/** What one player may see. Never contains other players' hands or tickets. */
export interface PlayerView {
  me: PlayerState;
  opponents: OpponentView[];
  phase: Phase;
  currentPlayer: PlayerId;
  market: Card[];
  deckSize: number;
  ticketPileSize: number;
  claims: Record<RouteId, PlayerId>;
  finalTurnsLeft: number | null;
  /** The Longest line of every Player so far, in Route length. Public: it follows from the Claimed routes. */
  longestLines: Record<PlayerId, number>;
  /** This Player's own Destination tickets that are connected now. Never another Player's. */
  ticketsCompleted: TicketId[];
  /** How many of this Player's pending Destination tickets they must keep. 0 when none are pending. */
  keepAtLeast: number;
  /** Train cards the current Player has drawn this Turn: 0, or 1 while the second draw waits. */
  drawsThisTurn: number;
}

export interface FinalScore {
  player: PlayerId;
  routePoints: number;
  ticketsCompleted: TicketId[];
  ticketsFailed: TicketId[];
  ticketPoints: number;
  longestLine: number;
  longestLineBonus: number;
  total: number;
  /** 1 is the winner. Players tied on every tie-break share a rank, so a shared win is two or more 1s. */
  rank: number;
}
