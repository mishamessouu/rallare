// The tutorial script: data only. A list of steps that a first-time Player
// walks through on a real Game, set up from a fixed Seed. Each step names its
// words (a key in the Message table), what to light up, what the learner must
// do, and checks on the Game state before and after. The runner (run.ts) plays
// it through the real Rules, so the script cannot teach a rule the engine does
// not enforce. The 3D Board can run the same script with its own pictures.
//
// The Seed and the Actions belong together. If the rules numbers, the Map or
// the deal change, the walk test (test/tutorial.test.ts) fails and names the
// step. Then look for a new Seed with the same story: the Market shows a Wild
// card on both of the first Turns, the first Route takes a Wild card, the second
// one finishes a Destination ticket, and the very last Claim finishes the
// other ticket and wins a Game the learner was losing. Of the first 24,000
// Seeds (2026-12-26) only 11031 tells it.
import type { Action, Card, Hand, Phase, PlayerId, RouteId, RuleErrorCode, TicketId } from '@rallare/engine';
import type { TUTORIAL_TEXT } from '../words.js';

export type TutorialStepId = keyof typeof TUTORIAL_TEXT;

/** A part of the table that a Next step points at. A step with an Action points at what the Action needs. */
export type Highlight = 'tickets' | 'players' | 'ticketPile';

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
  /** The kept Destination tickets the Player has connected so far. */
  | { kind: 'completed'; player: PlayerId; tickets: TicketId[] }
  | { kind: 'piecesLeft'; player: PlayerId; n: number }
  /** The Final score: this Player completed and failed these tickets, and holds the Longest line. */
  | { kind: 'finalScore'; player: PlayerId; completed: TicketId[]; failed: TicketId[]; longestLine: boolean; rank: number };

/** What ends a step. */
export type StepDo =
  /** The learner reads, then presses Next. */
  | { kind: 'next' }
  /** The learner takes exactly this Action on the table. */
  | { kind: 'act'; action: Action }
  /** On Next, the table plays the middle of the Game for both Players. */
  | { kind: 'skipAhead'; actions: Action[] };

export interface TutorialStep {
  id: TutorialStepId;
  do: StepDo;
  highlight?: Highlight;
  /** The Destination ticket this step talks about. */
  ticket?: TicketId;
  /** Checks that hold when the step starts. */
  pre?: Check[];
  /** Checks that hold after the step's own Action, before `then`. */
  post?: Check[];
  /** What the other Player does right after this step. */
  then?: Action[];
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

/** The middle of the Game, Turn by Turn for both Players: a recording, so it plays the same for ever. */
const MIDDLE = `
  market 1, market 1, deck, deck, deck, deck, r70 2 blue 1 wild, r6 2 purple 1 wild, deck, deck, deck,
  deck, r66 2 yellow, deck, deck, deck, deck, r11 2 red, deck, deck, r19 2 black, deck, deck, deck,
  deck, r2 4 blue, deck, deck, deck, deck, r32 2 yellow, deck, deck, deck, deck, r36 2 orange,
  r20 3 white, deck, deck, deck, deck, r42 2 yellow, r15 4 purple, deck, deck, deck, deck,
  r12 2 red 1 wild, deck, deck, deck, deck, r40 2 white, deck, deck, deck, deck, r44 2 white,
  r13 3 green, deck, deck, deck, deck, r34 2 black 1 wild, deck, deck, deck, deck, r29 3 black 1 wild,
  r47 2 blue 1 wild, deck, deck, deck, deck, deck, deck, deck, deck, r25 3 green 1 wild, r50 2 black,
  deck, deck, deck, deck, deck, deck, r4 2 yellow 1 wild, r37 2 red 2 wild, deck, deck, deck, deck,
  r21 3 orange, deck, deck, deck, deck, r51 2 yellow, deck, deck, deck, deck, r54 2 green,
  r56 2 purple, deck, deck, deck, deck, r48 3 white, r52 2 blue, deck, deck, deck, deck
`;

/** Reads Actions written short: "deck", "market 2", or "r71 1 red 1 wild" for a Claim and its payment. */
function moves(text: string): Action[] {
  return text.trim().split(/,\s*/).map((move) => {
    const [what = '', ...rest] = move.split(' ');
    if (what === 'deck') return { type: 'drawDeck' };
    if (what === 'market') return { type: 'drawMarket', index: Number(rest[0]) };
    const cards: Partial<Hand> = {};
    for (let i = 0; i < rest.length; i += 2) cards[rest[i + 1] as Card] = Number(rest[i]);
    return { type: 'claimRoute', routeId: what, cards };
  });
}

export const TUTORIAL: TutorialScript = {
  seed: 11031,
  seats: [YOU, BO],
  learner: YOU,
  steps: [
    { id: 'welcome', do: { kind: 'next' } },
    {
      id: 'keepTickets',
      do: { kind: 'act', action: { type: 'keepTickets', ticketIds: ['t1', 't17'] } },
      pre: [{ kind: 'phase', is: 'choosingTickets' }, { kind: 'pendingTickets', player: YOU, n: 3 }],
      post: [{ kind: 'keptTickets', player: YOU, ids: ['t1', 't17'] }],
      then: [{ type: 'keepTickets', ticketIds: ['t10', 't15'] }],
    },
    {
      id: 'drawMarket',
      do: { kind: 'act', action: { type: 'drawMarket', index: 2 } },
      pre: [{ kind: 'phase', is: 'playing' }, { kind: 'turnOf', player: YOU }, { kind: 'marketHas', card: 'red' }],
      post: [{ kind: 'handGained', player: YOU, card: 'red', n: 1 }, { kind: 'marketFull' }, { kind: 'turnOf', player: YOU }],
    },
    {
      id: 'secondCard',
      do: { kind: 'act', action: { type: 'drawDeck' } },
      pre: [{ kind: 'refuses', player: YOU, action: { type: 'drawMarket', index: 1 }, code: 'wildAsSecondCard' }],
      post: [{ kind: 'turnOf', player: BO }],
      then: moves('r1 1 red'),
    },
    {
      id: 'wildCard',
      do: { kind: 'act', action: { type: 'drawMarket', index: 1 } },
      pre: [{ kind: 'turnOf', player: YOU }, { kind: 'marketHas', card: 'wild' }],
      post: [{ kind: 'handGained', player: YOU, card: 'wild', n: 1 }, { kind: 'turnOf', player: BO }],
      then: moves('r9 1 yellow'),
    },
    {
      id: 'claim',
      do: { kind: 'act', action: { type: 'claimRoute', routeId: 'r71', cards: { red: 1, wild: 1 } } },
      pre: [{ kind: 'turnOf', player: YOU }],
      post: [{ kind: 'claimScored', player: YOU, route: 'r71' }, { kind: 'turnOf', player: BO }],
      then: moves('market 0, market 0'),
    },
    {
      id: 'finishTicket',
      ticket: 't1',
      do: { kind: 'act', action: { type: 'claimRoute', routeId: 'r74', cards: { green: 2 } } },
      pre: [{ kind: 'turnOf', player: YOU }, { kind: 'completed', player: YOU, tickets: [] }],
      post: [{ kind: 'claimScored', player: YOU, route: 'r74' }, { kind: 'completed', player: YOU, tickets: ['t1'] }],
    },
    { id: 'ticketDone', ticket: 't1', do: { kind: 'next' }, highlight: 'tickets' },
    { id: 'longestLine', do: { kind: 'next' }, highlight: 'players' },
    {
      id: 'skipAhead', do: { kind: 'skipAhead', actions: moves(MIDDLE) }, highlight: 'ticketPile',
      post: [{ kind: 'phase', is: 'playing' }, { kind: 'turnOf', player: YOU }, { kind: 'piecesLeft', player: YOU, n: 4 }],
    },
    {
      id: 'finalRound',
      do: { kind: 'act', action: { type: 'claimRoute', routeId: 'r60', cards: { blue: 2 } } },
      post: [{ kind: 'phase', is: 'finalRound' }, { kind: 'piecesLeft', player: YOU, n: 2 }, { kind: 'turnOf', player: BO }],
      then: moves('r49 2 black 2 wild'),
    },
    {
      id: 'lastTurn',
      ticket: 't17',
      do: { kind: 'act', action: { type: 'claimRoute', routeId: 'r65', cards: { red: 2 } } },
      pre: [{ kind: 'phase', is: 'finalRound' }, { kind: 'turnOf', player: YOU }, { kind: 'completed', player: YOU, tickets: ['t1'] }],
      post: [{ kind: 'phase', is: 'ended' }],
    },
    {
      id: 'scores', do: { kind: 'next' },
      pre: [{ kind: 'finalScore', player: YOU, completed: ['t1', 't17'], failed: [], longestLine: true, rank: 1 }],
    },
  ],
};
