// The words about the rules: the log lines, the Rule errors, the tutorial and
// the Rules card. Every other word on screen is in messages.ts.
import { CARD_COLORS, DEFAULT_RULES, FIXED_RULES, type Card, type FixedRules, type RouteColor, type RuleErrorCode, type RulesConfig } from '@rallare/engine';

/** A plain message for each Rule error. The type makes a missing code a compile error. */
export const RULE_ERRORS: Record<RuleErrorCode, string> = {
  invalidAction: 'The Game did not understand that. Try again.',
  unknownPlayer: 'That Player is not in this Game.',
  gameEnded: 'The Game is over.',
  notYourTurn: 'It is not your Turn.',
  wrongPhase: 'First, every Player chooses their starting Destination tickets.',
  notBuiltYet: 'That part of the rules is not built yet.',
  ticketsPending: 'Choose which Destination tickets to keep first.',
  noPendingTickets: 'You have no drawn Destination tickets to keep.',
  ticketNotPending: 'You can only keep the Destination tickets you just drew.',
  duplicateTicket: 'You chose the same Destination ticket twice.',
  tooFewTicketsKept: 'Keep more Destination tickets. The number under the tickets is the minimum.',
  noTicketsLeft: 'The Destination ticket pile is empty.',
  drawInProgress: 'Take your second Train card first.',
  deckEmpty: 'The Deck and the discard pile are empty. Take a card from the Market.',
  noSuchMarketCard: 'That Market card is not there any more.',
  wildAsSecondCard: 'A Wild card from the Market cannot be your second card.',
  noSuchRoute: 'That Route is not on the Map.',
  routeAlreadyClaimed: 'Somebody already claimed that Route.',
  doubleRouteOwned: 'You already hold the other Route of this pair.',
  doubleRouteClosed: 'This Route closed when the Route next to it was claimed. With 2 or 3 Players, only one Route of a pair is open.',
  notEnoughTrainPieces: 'You do not have enough Train pieces left for this Route.',
  invalidCards: 'Those cards are not a valid payment.',
  wrongCardCount: 'You do not hold enough matching Train cards for this Route.',
  wrongCardColor: 'Those Train cards do not match the colour of this Route.',
  cardsNotInHand: 'You do not hold those Train cards.',
};

export const CARD_NAMES: Record<Card, string> = {
  red: 'red', orange: 'orange', yellow: 'yellow', green: 'green', blue: 'blue',
  purple: 'purple', black: 'black', white: 'white', wild: 'Wild',
};

export const LOG = {
  marketCard: (who: string, card: Card) => `${who} took ${card === 'orange' ? 'an' : 'a'} ${CARD_NAMES[card]} card from the Market.`,
  deckCard: (who: string) => `${who} drew a card from the Deck.`,
  marketReset: (limit: number) => `The Market showed ${limit} or more Wild cards, so it was dealt again.`,
  claimed: (who: string, route: string, points: number) => `${who} claimed ${route} for ${points} ${points === 1 ? 'point' : 'points'}.`,
  ticketsDrawn: (who: string, count: number) => `${who} drew ${count} Destination ${count === 1 ? 'ticket' : 'tickets'}.`,
  ticketsKept: (who: string, count: number) => `${who} kept ${count} Destination ${count === 1 ? 'ticket' : 'tickets'}.`,
  finalRound: (who: string, at: number) => `${who} ended a Turn with ${at} or fewer Train pieces. The Final round starts: every Player gets one more Turn.`,
  skipped: (who: string) => `${who} could do nothing, so their Turn was skipped.`,
  ended: () => 'The Game is over.',
};

// ---- Rules card and tutorial ----
// Every number about the rules comes from the rules config or FIXED_RULES at
// run time, never from this text (test/tutorial-text.test.ts checks it).

/** What a rules text needs: the rules numbers, and the facts of one Game state. */
export interface RulesNumbers {
  rules: RulesConfig;
  fixed: FixedRules;
  /** How many Train card colours there are, Wild not counted. */
  colours: number;
}

export interface TutorialFacts {
  /** The Market card that the step's Action takes. */
  card?: Card;
  route?: { name: string; length: number; color: RouteColor; points: number };
  payment?: { card: Card; n: number }[];
  /** The Destination tickets to choose from, and which ones the script keeps. */
  tickets?: { name: string; points: number; keep: boolean }[];
  /** The Destination ticket the step talks about. */
  ticket?: { name: string; points: number };
  piecesLeft?: number;
  /** The learner's Longest line so far. */
  line?: number;
  /** How many Route points the learner is behind. */
  behind?: number;
  /** The Final scores, once the Game has ended. */
  totals?: { you: number; other: number };
}

export interface TutorialText {
  title: string;
  /** One or two short sentences. */
  lines: string[];
  /** The button of a step that waits for it. */
  next?: string;
  /** What the foreman says when the learner tries something else. */
  hint?: string;
  /** What the foreman says while the others play after this step. */
  after?: string;
}

/** The learner's name must also read well as "Rookie wins!". */
export const TUTORIAL_NAMES = { you: 'Rookie', bo: 'Bo' } as const;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const colourName = (c: RouteColor) => (c === 'grey' ? 'grey' : CARD_NAMES[c]);
const pay = (p: TutorialFacts['payment']) => (p ?? []).map((x) => `${x.n} ${CARD_NAMES[x.card]}`).join(' and ');
const names = (list: string[]) => (list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
const kept = (f: TutorialFacts) => names((f.tickets ?? []).filter((t) => t.keep).map((t) => t.name));
const returned = (f: TutorialFacts) => names((f.tickets ?? []).filter((t) => !t.keep).map((t) => t.name));

/** The points a Route scores, by length, from the rules config. */
export function pointsRows(rules: RulesConfig): { length: number; points: number }[] {
  return Object.entries(rules.routePoints)
    .map(([length, points]) => ({ length: Number(length), points }))
    .sort((a, b) => a.length - b.length);
}

export const POINTS_TABLE = { length: 'Route length', points: 'Points' };

/** The words of each tutorial step, said by the foreman. The keys are the step ids of the tutorial script. */
export const TUTORIAL_TEXT = {
  welcome: (_: RulesNumbers, _f: TutorialFacts): TutorialText => ({
    title: 'Welcome aboard, rookie!',
    lines: ["I'm Rut, the foreman. Link Cities with your own Routes, and score more points than my friend Bo."],
    next: "Let's build",
  }),
  keepTickets: (_: RulesNumbers, f: TutorialFacts): TutorialText => ({
    title: 'Your secret tickets',
    lines: [
      'Connect both Cities on a Destination ticket to win its points. Fail, and you lose them.',
      `${returned(f)} is a long haul. Drop it and keep the others.`,
    ],
    hint: `Keep ${kept(f)}. Drop ${returned(f)}.`,
    after: 'Good choice. Bo picks tickets too.',
  }),
  drawMarket: ({ fixed }: RulesNumbers, f: TutorialFacts): TutorialText => ({
    title: 'Cards pay for Routes',
    lines: [`On your Turn you can take ${fixed.drawsPerTurn} Train cards. Start with the ${f.card ? CARD_NAMES[f.card] : ''} one in the Market.`],
    hint: `Take the ${f.card ? CARD_NAMES[f.card] : ''} card from the Market. We need it soon.`,
  }),
  secondCard: (_: RulesNumbers, _f: TutorialFacts): TutorialText => ({
    title: 'Feeling lucky?',
    lines: ['Take your second card from the Deck, face down. Only you will see it.'],
    hint: 'Take this one from the Deck. A face-up Wild card can never be your second card.',
    after: "Nice draw! Now it's Bo's Turn.",
  }),
  wildCard: (_: RulesNumbers, _f: TutorialFacts): TutorialText => ({
    title: 'Ooh, a Wild card!',
    lines: ['It counts as any colour. So good that taking a face-up one is your whole Turn. Grab it!'],
    hint: 'The Wild card in the Market. Quick, before Bo sees it!',
    after: 'Lovely. Bo is up.',
  }),
  claim: (_: RulesNumbers, f: TutorialFacts): TutorialText => ({
    title: 'Claim your first Route!',
    lines: [
      `${f.route?.name ?? ''} costs ${f.route?.length ?? ''} ${f.route ? colourName(f.route.color) : ''} cards. You have ${pay(f.payment)}: perfect.`,
      'Click the glowing Route, then Claim.',
    ],
    hint: `Click ${f.route?.name ?? ''} on the Map. It glows.`,
    after: `Choo choo! ${plural(f.route?.points ?? 0, 'point', 'points')} for you. Bo's Turn.`,
  }),
  finishTicket: (_: RulesNumbers, f: TutorialFacts): TutorialText => ({
    title: 'Now finish the ticket',
    lines: [
      `${f.route?.name ?? ''} completes ${f.ticket?.name ?? ''}.`,
      `A grey Route takes any one colour. Pay ${pay(f.payment)}.`,
    ],
    hint: `Click ${f.route?.name ?? ''} on the Map. It glows.`,
  }),
  ticketDone: (_: RulesNumbers, f: TutorialFacts): TutorialText => ({
    title: 'Ticket connected!',
    lines: [`${f.ticket?.name ?? ''} is worth ${plural(f.ticket?.points ?? 0, 'point', 'points')} at the end. Nobody can take it from you.`],
    next: 'Woohoo!',
  }),
  longestLine: ({ rules }: RulesNumbers, f: TutorialFacts): TutorialText => ({
    title: 'Keep the line going',
    lines: [`Your Routes make an unbroken line of ${f.line ?? ''}. The Longest line at the end earns ${rules.longestLineBonus} extra points.`],
    next: 'Got it',
  }),
  skipAhead: ({ rules }: RulesNumbers, _f: TutorialFacts): TutorialText => ({
    title: 'Full steam ahead',
    lines: [
      `Hungry for more? A Turn can also draw ${rules.ticketDraw.draw} new tickets: keep at least ${rules.ticketDraw.keepAtLeast}.`,
      "Now hold on to your cap. We're jumping to the end of the Game!",
    ],
    next: 'Full speed!',
    after: 'Woooosh!',
  }),
  finalRound: ({ rules }: RulesNumbers, f: TutorialFacts): TutorialText => ({
    title: 'The end is near',
    lines: [
      `You have ${plural(f.piecesLeft ?? 0, 'Train piece', 'Train pieces')} left. When somebody gets down to ${rules.finalRoundAt}, every Player gets one last Turn.`,
      `Claim ${f.route?.name ?? ''} and start the Final round!`,
    ],
    hint: `Click ${f.route?.name ?? ''} on the Map. It glows.`,
    after: 'Final round! Bo takes a last Turn.',
  }),
  lastTurn: (_: RulesNumbers, f: TutorialFacts): TutorialText => ({
    title: 'Your last Turn',
    lines: [
      `Bo is ${plural(f.behind ?? 0, 'point', 'points')} ahead. But look: ${f.route?.name ?? ''} completes ${f.ticket?.name ?? ''}, worth ${f.ticket?.points ?? ''}!`,
      'Claim it and steal the win.',
    ],
    hint: `${f.route?.name ?? ''}! It's glowing, go go go!`,
  }),
  scores: (_: RulesNumbers, f: TutorialFacts): TutorialText => ({
    title: 'You did it!',
    lines: [`${f.totals?.you ?? ''} to ${f.totals?.other ?? ''}. Routes, tickets and the Longest line: that's the whole game. Now go beat your friends.`],
  }),
} satisfies Record<string, (n: RulesNumbers, f: TutorialFacts) => TutorialText>;

/** The words around the tutorial: buttons, labels, and hints. */
export const TUTORIAL_UI = {
  coach: 'Rut, the foreman',
  step: (i: number, n: number) => `Step ${i} of ${n}`,
  leave: 'Leave',
  wait: 'Hold on, let Bo finish.',
  pressNext: 'Press the button down here first.',
  createRoom: 'Create a Room',
  again: 'Play the tutorial again',
  broken: 'Oh no, the lesson went off the rails. Start it again, or jump straight into a Game.',
};

/** The buttons of the Rules card on the hot-seat table. */
export const HELP = {
  rulesCard: 'Rules card',
  close: 'Close',
};

/** The Rules card: every rule on one screen. */
export function rulesCard({ rules, fixed, colours }: RulesNumbers): { title: string; sections: { head: string; items: string[]; pointsTable?: boolean }[] } {
  return {
    title: 'Rules card',
    sections: [
      {
        head: 'Goal',
        items: ['Most points at the end wins. Points come from claimed Routes, finished Destination tickets, and the Longest line.'],
      },
      {
        head: 'Start',
        items: [
          `${fixed.minPlayers} to ${fixed.maxPlayers} Players. Each gets ${rules.trainPieces} Train pieces and ${rules.startingHand} Train cards.`,
          `The Deck: ${rules.cardsPerColor} cards of each of ${colours} colours, and ${rules.wildCards} Wild cards. A Wild card counts as any colour. ${rules.marketSize} cards lie face up as the Market.`,
          `Each Player draws ${rules.startingTickets.draw} Destination tickets and keeps at least ${rules.startingTickets.keepAtLeast}.`,
          'A random Player goes first. Then Turns go in seat order.',
        ],
      },
      {
        head: 'Your Turn: do exactly one',
        items: [
          `Draw Train cards: take ${fixed.drawsPerTurn}, one at a time, from the Market or the top of the Deck. A face-up Wild card is your whole draw, and never your second card. A Wild card from the Deck is a normal draw.`,
          'Claim a Route: pay cards equal to its length, all in its colour. A grey Route takes any one colour. Wild cards count as any colour. Put one Train piece on each space and score at once.',
          `Draw Destination tickets: draw ${rules.ticketDraw.draw}, keep at least ${rules.ticketDraw.keepAtLeast}. The rest go to the bottom of the pile.`,
        ],
        pointsTable: true,
      },
      {
        head: 'Cards and Routes',
        items: [
          `The Market refills at once. If it shows ${rules.marketWildLimit} or more Wild cards, all ${rules.marketSize} are replaced.`,
          'Paid cards go to the discard pile. When the Deck runs out, the discard pile is shuffled into a new Deck.',
          'You need at least as many Train pieces as the Route is long.',
          `Double routes: one Player never claims both. With fewer than ${fixed.playersForBothDoubleRoutes} Players, only one Route of each pair can be claimed.`,
        ],
      },
      {
        head: 'The end',
        items: [
          `When a Player ends a Turn with ${rules.finalRoundAt} or fewer Train pieces, every Player, that one too, gets one more Turn. Then the Game ends.`,
          `Each finished Destination ticket adds its points; each unfinished one subtracts them. The Longest line earns ${rules.longestLineBonus} points; tied Players each get it.`,
          'Ties: more finished tickets wins, then the Longest line. Still tied: a shared win.',
        ],
      },
    ],
  };
}

/** The rules numbers that the tutorial and Rules card words read, from the engine at run time. */
export function rulesNumbers(rules: RulesConfig = DEFAULT_RULES): RulesNumbers {
  return { rules, fixed: FIXED_RULES, colours: CARD_COLORS.length };
}
