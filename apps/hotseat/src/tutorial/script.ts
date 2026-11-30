// The tutorial script: data only. A list of steps that a first-time Player
// walks through on a real Game, set up from a fixed Seed. Each step names its
// words (a key in the Message table), what to light up, what the learner must
// do, and checks on the Game state before and after. The runner (run.ts) plays
// it through the real Rules, so the script cannot teach a rule the engine does
// not enforce. The 3D Board can run the same script with its own pictures.
//
// The Seed and the Actions belong together. If the rules numbers, the Map, the
// deal, or the autoplay policy change, the walk test (test/tutorial.test.ts)
// fails and names the step. To find a new Seed, try Seeds in order with the
// same plan: the learner goes first, the Market shows a Wild card before and
// after the first card, a Wild card is there on the second Turn, the learner
// can then pay for a coloured Route with Wild cards, the other Player can pay
// for one Route of a Double route, the learner a grey Route; and after
// skipping ahead, the learner starts the Final round and ends with at least
// one finished and one unfinished Destination ticket. Eight Seeds below 230
// fit (2026-11-30); 183 is the one where the learner starts the Final round.
import type { Action, Card, Phase, PlayerId, RouteId, RuleErrorCode, TicketId } from '@rallare/engine';
import type { TUTORIAL_TEXT } from '../messages.js';

export type TutorialStepId = keyof typeof TUTORIAL_TEXT;

/** A part of the table that a step lights up. */
export type Highlight =
  | { kind: 'market'; index?: number }
  | { kind: 'deck' }
  | { kind: 'hand' }
  | { kind: 'pieces' }
  | { kind: 'tickets' }
  | { kind: 'ticketPile' }
  | { kind: 'players' }
  | { kind: 'log' }
  | { kind: 'route'; route: RouteId }
  | { kind: 'scores' };

/** A fact about the Game state that must hold. "Since the step started" compares with the state before the step. */
export type Check =
  | { kind: 'phase'; is: Phase }
  | { kind: 'turnOf'; player: PlayerId }
  /** The Rules refuse this Action now, with this Rule error. */
  | { kind: 'refuses'; player: PlayerId; action: Action; code: RuleErrorCode }
  | { kind: 'marketFull' }
  | { kind: 'marketHas'; card: Card }
  /** The Player holds this many more of the card than when the step started. */
  | { kind: 'handGained'; player: PlayerId; card: Card; n: number }
  /** The Player now holds the Route, scored its points from the table, and used one Train piece per unit of length. */
  | { kind: 'claimScored'; player: PlayerId; route: RouteId }
  | { kind: 'pendingTickets'; player: PlayerId; n: number }
  | { kind: 'keptTickets'; player: PlayerId; ids: TicketId[] }
  | { kind: 'piecesLeft'; player: PlayerId; n: number }
  /** The Player cannot pay for any Route now. */
  | { kind: 'cannotClaim'; player: PlayerId }
  /** The Final score: this Player completed and failed these tickets, and holds the Longest line. */
  | { kind: 'finalScore'; player: PlayerId; completed: TicketId[]; failed: TicketId[]; longestLine: boolean; rank: number };

/** What ends a step. */
export type StepDo =
  /** The learner reads, then presses Next. */
  | { kind: 'next' }
  /** The learner takes exactly this Action on the table. */
  | { kind: 'act'; action: Action }
  /** The table plays this many Actions for both Players with the autoplay policy, on Next. */
  | { kind: 'skipAhead'; actions: number };

/** Turns of the other Players that follow a step at once. */
export type Then =
  /** The other Players play with the autoplay policy until it is the learner's Turn again, or the Game ends. */
  | { kind: 'othersPlay' }
  | { kind: 'actions'; actions: { player: PlayerId; action: Action }[] };

export interface TutorialStep {
  id: TutorialStepId;
  do: StepDo;
  highlight?: Highlight[];
  /** Checks that hold when the step starts. */
  pre?: Check[];
  /** Checks that hold after the step's own Action, before `then`. */
  post?: Check[];
  then?: Then;
  /** Game facts the words need beyond the step's own Action and Routes. */
  facts?: ('piecesLeft' | 'scores')[];
}

export interface TutorialScript {
  seed: number;
  /** Seat ids in seat order. The names come from the Message table. */
  seats: PlayerId[];
  learner: PlayerId;
  steps: TutorialStep[];
}

const YOU = 'you';
const BO = 'bo';

export const TUTORIAL: TutorialScript = {
  seed: 183,
  seats: [YOU, BO],
  learner: YOU,
  steps: [
    { id: 'welcome', do: { kind: 'next' } },
    { id: 'goal', do: { kind: 'next' }, highlight: [{ kind: 'players' }] },
    { id: 'pieces', do: { kind: 'next' }, highlight: [{ kind: 'hand' }, { kind: 'pieces' }] },
    { id: 'cards', do: { kind: 'next' }, highlight: [{ kind: 'market' }, { kind: 'deck' }] },
    {
      id: 'startingTickets',
      do: { kind: 'act', action: { type: 'keepTickets', ticketIds: ['t2', 't18'] } },
      highlight: [{ kind: 'tickets' }],
      pre: [{ kind: 'phase', is: 'choosingTickets' }, { kind: 'pendingTickets', player: YOU, n: 3 }],
      post: [{ kind: 'keptTickets', player: YOU, ids: ['t2', 't18'] }],
      then: { kind: 'actions', actions: [{ player: BO, action: { type: 'keepTickets', ticketIds: ['t4', 't14'] } }] },
    },
    {
      id: 'turn', do: { kind: 'next' },
      pre: [{ kind: 'phase', is: 'playing' }, { kind: 'turnOf', player: YOU }],
    },
    {
      id: 'drawMarket',
      do: { kind: 'act', action: { type: 'drawMarket', index: 0 } },
      highlight: [{ kind: 'market', index: 0 }],
      pre: [{ kind: 'marketHas', card: 'wild' }],
      post: [{ kind: 'handGained', player: YOU, card: 'purple', n: 1 }, { kind: 'marketFull' }, { kind: 'turnOf', player: YOU }],
    },
    {
      id: 'secondCard',
      do: { kind: 'act', action: { type: 'drawDeck' } },
      highlight: [{ kind: 'deck' }],
      pre: [
        { kind: 'marketHas', card: 'wild' },
        { kind: 'refuses', player: YOU, action: { type: 'drawMarket', index: 0 }, code: 'wildAsSecondCard' },
      ],
      post: [{ kind: 'turnOf', player: BO }],
      then: { kind: 'othersPlay' },
    },
    {
      id: 'wildCard',
      do: { kind: 'act', action: { type: 'drawMarket', index: 0 } },
      highlight: [{ kind: 'market', index: 0 }, { kind: 'log' }],
      pre: [{ kind: 'turnOf', player: YOU }],
      post: [{ kind: 'handGained', player: YOU, card: 'wild', n: 1 }, { kind: 'turnOf', player: BO }],
      then: { kind: 'othersPlay' },
    },
    { id: 'claimIntro', do: { kind: 'next' }, highlight: [{ kind: 'route', route: 'r37' }, { kind: 'hand' }] },
    {
      id: 'claim',
      do: { kind: 'act', action: { type: 'claimRoute', routeId: 'r37', cards: { red: 2, wild: 2 } } },
      highlight: [{ kind: 'route', route: 'r37' }],
      post: [{ kind: 'claimScored', player: YOU, route: 'r37' }, { kind: 'turnOf', player: BO }],
      then: { kind: 'actions', actions: [{ player: BO, action: { type: 'claimRoute', routeId: 'r10', cards: { orange: 2 } } }] },
    },
    {
      id: 'doubleRoute', do: { kind: 'next' },
      highlight: [{ kind: 'route', route: 'r10' }, { kind: 'route', route: 'r11' }],
      pre: [
        { kind: 'turnOf', player: YOU },
        { kind: 'refuses', player: YOU, action: { type: 'claimRoute', routeId: 'r11', cards: { purple: 2 } }, code: 'doubleRouteClosed' },
      ],
    },
    {
      id: 'greyRoute',
      do: { kind: 'act', action: { type: 'claimRoute', routeId: 'r19', cards: { purple: 2 } } },
      highlight: [{ kind: 'route', route: 'r19' }],
      post: [{ kind: 'claimScored', player: YOU, route: 'r19' }],
      then: { kind: 'othersPlay' },
    },
    {
      id: 'drawTickets',
      do: { kind: 'act', action: { type: 'drawTickets' } },
      highlight: [{ kind: 'ticketPile' }],
      pre: [{ kind: 'turnOf', player: YOU }],
      post: [{ kind: 'pendingTickets', player: YOU, n: 3 }],
    },
    {
      id: 'keepTickets',
      do: { kind: 'act', action: { type: 'keepTickets', ticketIds: ['t12'] } },
      highlight: [{ kind: 'tickets' }],
      post: [{ kind: 'keptTickets', player: YOU, ids: ['t2', 't18', 't12'] }, { kind: 'turnOf', player: BO }],
      then: { kind: 'othersPlay' },
    },
    { id: 'marketReset', do: { kind: 'next' }, highlight: [{ kind: 'market' }] },
    {
      id: 'skipAhead', do: { kind: 'skipAhead', actions: 111 },
      post: [{ kind: 'phase', is: 'playing' }, { kind: 'turnOf', player: YOU }, { kind: 'piecesLeft', player: YOU, n: 4 }],
    },
    {
      id: 'finalTrigger',
      facts: ['piecesLeft'],
      do: { kind: 'act', action: { type: 'claimRoute', routeId: 'r71', cards: { red: 1, wild: 1 } } },
      highlight: [{ kind: 'route', route: 'r71' }, { kind: 'pieces' }],
      post: [{ kind: 'phase', is: 'finalRound' }, { kind: 'piecesLeft', player: YOU, n: 2 }, { kind: 'turnOf', player: BO }],
      then: { kind: 'othersPlay' },
    },
    {
      id: 'lastTurn',
      facts: ['piecesLeft'],
      do: { kind: 'act', action: { type: 'drawDeck' } },
      highlight: [{ kind: 'deck' }, { kind: 'log' }],
      pre: [{ kind: 'phase', is: 'finalRound' }, { kind: 'turnOf', player: YOU }, { kind: 'cannotClaim', player: YOU }],
    },
    {
      id: 'lastCard',
      do: { kind: 'act', action: { type: 'drawDeck' } },
      highlight: [{ kind: 'deck' }],
      post: [{ kind: 'phase', is: 'ended' }],
    },
    {
      id: 'scores', do: { kind: 'next' }, facts: ['scores'],
      highlight: [{ kind: 'scores' }],
      pre: [{ kind: 'finalScore', player: YOU, completed: ['t2', 't12'], failed: ['t18'], longestLine: true, rank: 1 }],
    },
    { id: 'tips', do: { kind: 'next' } },
    { id: 'done', do: { kind: 'next' } },
  ],
};
