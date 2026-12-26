// The Message table: every word about the rules that the hot-seat table
// shows. One English entry for each Rule error code, and the log lines.
// The online pages add the words of the Room: the front page, the Lobby, and
// the Lobby errors (pillar 6).
import { CARD_COLORS, DEFAULT_RULES, FIXED_RULES, type Card, type FixedRules, type RouteColor, type RuleErrorCode, type RulesConfig } from '@rallare/engine';
import type { GoneReason, LobbyErrorCode } from './table-state.js';

/** A plain message for each Rule error. The type makes a missing code a compile error. */
export const RULE_ERRORS: Record<RuleErrorCode, string> = {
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
  piecesLeft?: number;
  scores?: { name: string; routes: number; tickets: number; line: number; bonus: number; total: number; rank: number }[];
}

export interface TutorialText {
  title: string;
  lines: string[];
  bullets?: string[];
  /** Show the points table under the text. */
  pointsTable?: boolean;
  /** Show the Final scores table under the text. */
  scoresTable?: boolean;
}

export const TUTORIAL_NAMES = { you: 'You', bo: 'Bo' } as const;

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

/** The words of each tutorial step. The keys are the step ids of the tutorial script. */
export const TUTORIAL_TEXT = {
  welcome: (_: RulesNumbers, _f: TutorialFacts): TutorialText => ({
    title: 'Learn to play',
    lines: [
      'This short Game teaches you every rule by playing it.',
      `You play against ${TUTORIAL_NAMES.bo}. The computer plays ${TUTORIAL_NAMES.bo}, by the same rules as you.`,
      'Every move here is a real move. The same rules engine as in a real Game checks each one.',
    ],
  }),
  goal: ({ rules }: RulesNumbers, _f: TutorialFacts): TutorialText => ({
    title: 'The goal',
    lines: ['The Player with the most points at the end wins. You get points in these ways:'],
    bullets: [
      'Claim Routes between Cities. A long Route scores much more than a short one.',
      'Finish your Destination tickets. A ticket you do not finish costs you its points.',
      `Build the Longest line of Routes: a bonus of ${rules.longestLineBonus} points.`,
    ],
  }),
  pieces: ({ rules }: RulesNumbers, _f: TutorialFacts): TutorialText => ({
    title: 'Your cards and Train pieces',
    lines: [
      `Each Player starts with ${rules.startingHand} Train cards and ${rules.trainPieces} Train pieces.`,
      'Train cards pay for Routes. Train pieces go on the Map when you claim a Route.',
      'Your cards are secret. Everyone sees how many Train pieces each Player has left.',
    ],
  }),
  cards: ({ rules, colours }: RulesNumbers, _f: TutorialFacts): TutorialText => ({
    title: 'The Train cards',
    lines: [
      `The Deck has ${rules.cardsPerColor} cards in each of ${colours} colours, and ${rules.wildCards} Wild cards.`,
      'A Wild card counts as any colour you need.',
      `${rules.marketSize} cards lie face up next to the Deck. This is the Market. Any Player can take from it.`,
    ],
  }),
  startingTickets: ({ rules }: RulesNumbers, f: TutorialFacts): TutorialText => ({
    title: 'Destination tickets',
    lines: [
      `You drew ${rules.startingTickets.draw} Destination tickets. Each one names a pair of Cities and its points.`,
      'Connect the pair with your own Routes before the Game ends, and you get the points. If you do not, you lose them.',
      `At the start you keep at least ${rules.startingTickets.keepAtLeast}. The others go to the bottom of the ticket pile.`,
      `For this lesson, keep ${kept(f)}. Return ${returned(f)}: it is far away. Then press Keep.`,
      `${TUTORIAL_NAMES.bo} chooses at the same time. Nobody else sees your tickets.`,
      `If you know a boxed edition of this kind of game: some deal more starting tickets. Here every Player draws ${rules.startingTickets.draw}.`,
    ],
  }),
  turn: (_: RulesNumbers, _f: TutorialFacts): TutorialText => ({
    title: 'A Turn',
    lines: ['Players take Turns in seat order. A random Player goes first: here it is you. On your Turn, you do exactly one of these:'],
    bullets: ['Draw Train cards.', 'Claim a Route.', 'Draw Destination tickets.'],
  }),
  drawMarket: ({ fixed }: RulesNumbers, f: TutorialFacts): TutorialText => ({
    title: 'Draw Train cards',
    lines: [
      `When you draw, you take ${fixed.drawsPerTurn} Train cards, one at a time.`,
      'Each card comes from the Market or from the top of the Deck.',
      `Take the ${f.card ? CARD_NAMES[f.card] : ''} card from the Market.`,
    ],
  }),
  secondCard: (_: RulesNumbers, _f: TutorialFacts): TutorialText => ({
    title: 'Your second card',
    lines: [
      'The Market filled up again from the Deck at once.',
      'A Wild card from the Market can never be your second card. The game does not let you take it now.',
      'Draw your second card from the top of the Deck. You do not see it before you take it. A Wild card from the Deck counts as a normal card.',
    ],
  }),
  wildCard: (_: RulesNumbers, _f: TutorialFacts): TutorialText => ({
    title: 'A Wild card from the Market',
    lines: [
      `${TUTORIAL_NAMES.bo} took a Turn. "What happened" shows each move.`,
      'Now take the Wild card from the Market.',
      'A face-up Wild card is your whole draw: you get no second card.',
    ],
  }),
  claimIntro: (_: RulesNumbers, _f: TutorialFacts): TutorialText => ({
    title: 'Claim a Route',
    lines: [
      'A Route has a length: the number of spaces between its Cities. To claim it, pay that many Train cards.',
      'The cards must all be the colour of the Route. Wild cards count as any colour.',
      'You put one Train piece on each space, so you need at least that many Train pieces.',
      'Paid cards go to the discard pile. The Route is yours for the rest of the Game, and you score at once:',
    ],
    pointsTable: true,
  }),
  claim: (_: RulesNumbers, f: TutorialFacts): TutorialText => ({
    title: `Claim ${f.route?.name ?? ''}`,
    lines: [
      `This Route has length ${f.route?.length ?? ''} and is ${f.route ? colourName(f.route.color) : ''}. Pay ${pay(f.payment)}.`,
      'Click the Route on the Map, then press Claim.',
      `You score ${plural(f.route?.points ?? 0, 'point', 'points')} and use ${plural(f.route?.length ?? 0, 'Train piece', 'Train pieces')}.`,
    ],
  }),
  doubleRoute: ({ fixed }: RulesNumbers, f: TutorialFacts): TutorialText => ({
    title: 'Double routes',
    lines: [
      `${TUTORIAL_NAMES.bo} claimed ${f.route?.name ?? ''}. A second Route runs next to it, between the same Cities. Such a pair is a Double route.`,
      'One Player can never claim both Routes of a pair.',
      `With ${fixed.playersForBothDoubleRoutes} Players, another Player may still claim the second Route.`,
      `With fewer than ${fixed.playersForBothDoubleRoutes} Players, only one Route of each pair can be claimed. This lesson has fewer, so the other Route of this pair is now closed.`,
    ],
  }),
  greyRoute: (_: RulesNumbers, f: TutorialFacts): TutorialText => ({
    title: 'Grey Routes',
    lines: [
      'A grey Route takes cards of any one colour. All the cards must be the same colour, and Wild cards still count as any colour.',
      `Claim ${f.route?.name ?? ''} with ${pay(f.payment)}.`,
    ],
  }),
  drawTickets: ({ rules }: RulesNumbers, _f: TutorialFacts): TutorialText => ({
    title: 'More Destination tickets',
    lines: [
      `${TUTORIAL_NAMES.bo} took a Turn. Now try the third choice: draw Destination tickets. It takes your whole Turn.`,
      `You draw ${rules.ticketDraw.draw} tickets from the top of the pile. Press Draw Destination tickets.`,
    ],
  }),
  keepTickets: ({ rules }: RulesNumbers, f: TutorialFacts): TutorialText => ({
    title: 'Choose your new tickets',
    lines: [
      `Keep at least ${rules.ticketDraw.keepAtLeast}. The others go to the bottom of the pile.`,
      'More tickets can mean more points. But each ticket you do not finish counts against you.',
      `For this lesson, keep ${kept(f)} and return the others. Then press Keep.`,
    ],
  }),
  marketReset: ({ rules }: RulesNumbers, _f: TutorialFacts): TutorialText => ({
    title: 'More card rules',
    lines: [
      `If the Market ever shows ${rules.marketWildLimit} or more Wild cards, all ${rules.marketSize} cards go to the discard pile and ${rules.marketSize} new cards are dealt. The table does this for you.`,
      'When the Deck runs out, the discard pile is shuffled into a new Deck.',
    ],
  }),
  skipAhead: (_: RulesNumbers, _f: TutorialFacts): TutorialText => ({
    title: 'Skip ahead',
    lines: [`Now you and ${TUTORIAL_NAMES.bo} take many Turns, by the same rules. Press Next to jump ahead to near the end.`],
  }),
  finalTrigger: ({ rules }: RulesNumbers, f: TutorialFacts): TutorialText => ({
    title: 'The Final round',
    lines: [
      `Many Turns later, you have ${plural(f.piecesLeft ?? 0, 'Train piece', 'Train pieces')} left.`,
      `When a Player ends a Turn with ${rules.finalRoundAt} or fewer Train pieces, the Final round starts. Every Player, that one too, gets one more Turn. Then the Game ends.`,
      `Claim ${f.route?.name ?? ''} with ${pay(f.payment)}. It starts the Final round.`,
    ],
  }),
  lastTurn: ({ fixed }: RulesNumbers, f: TutorialFacts): TutorialText => ({
    title: 'Your last Turn',
    lines: [
      `${TUTORIAL_NAMES.bo} took their last Turn. Now you take yours, and then the Game ends.`,
      `You have ${plural(f.piecesLeft ?? 0, 'Train piece', 'Train pieces')} left, but no cards for a Route you can still claim. Draw ${fixed.drawsPerTurn} Train cards from the Deck.`,
    ],
  }),
  lastCard: (_: RulesNumbers, _f: TutorialFacts): TutorialText => ({
    title: 'Your last card',
    lines: ['Take your second card from the Deck.'],
  }),
  scores: ({ rules }: RulesNumbers, _f: TutorialFacts): TutorialText => ({
    title: 'Final scores',
    lines: ['The Game is over. The table counts the score for you:'],
    bullets: [
      'Route points were added each time a Player claimed a Route.',
      'Each finished Destination ticket adds its points. Each unfinished one subtracts its points.',
      `Longest line: the longest unbroken path of one Player's own Routes, counted in Route length. It earns ${rules.longestLineBonus} points. If Players tie, each of them gets it.`,
      'The highest total wins. On a tie, the Player with more finished tickets wins. Then the Player with the Longest line.',
    ],
    scoresTable: true,
  }),
  tips: (_: RulesNumbers, _f: TutorialFacts): TutorialText => ({
    title: 'Tips (not rules)',
    lines: ['A sharp Player knows these. They are advice, not rules.'],
    bullets: [
      'Keep tickets whose Cities lie near each other. One line of Routes can finish more than one ticket.',
      'Long Routes give more points for each Train piece. Look at the points table.',
      'Collect cards of one colour before you claim. Use Wild cards to finish long Routes.',
      'Claim the Route you need most first, before another Player takes it.',
      "Watch the other Players' Train pieces. When they run low, the end is near.",
      'Draw new tickets early in the Game. A late ticket is hard to finish.',
    ],
  }),
  done: (_: RulesNumbers, _f: TutorialFacts): TutorialText => ({
    title: 'You are ready',
    lines: [
      'You know every rule now. The Rules card holds them all on one screen.',
      'In a Game, open it at any time with the Rules card button.',
    ],
  }),
} satisfies Record<string, (n: RulesNumbers, f: TutorialFacts) => TutorialText>;

/** The words around the tutorial: buttons, labels, and hints. */
export const TUTORIAL_UI = {
  pageTitle: 'How to play | Rallare',
  heading: 'How to play',
  next: 'Next',
  finish: 'Play a Game',
  restart: 'Start the lesson again',
  step: (i: number, n: number) => `Step ${i} of ${n}`,
  rulesCard: 'Rules card',
  close: 'Close',
  leave: 'Leave the lesson',
  followStep: 'In this lesson, do the step in the yellow box. The light shows where.',
  keep: (n: number) => `Keep ${plural(n, 'ticket', 'tickets')}`,
  claim: 'Claim',
  suggestKeep: 'Keep',
  suggestReturn: 'Return',
  pay: (p: { card: Card; n: number }[]) => `Pay ${pay(p)}`,
  drawTickets: (left: number) => `Draw Destination tickets (${left} left)`,
  market: 'Market',
  deck: 'Deck',
  hand: 'Your Train cards',
  piecesLeft: (n: number) => `${plural(n, 'Train piece', 'Train pieces')} left`,
  tickets: 'Your Destination tickets',
  newTickets: 'Choose Destination tickets',
  noTickets: 'None kept yet.',
  players: 'Players',
  points: 'Route points',
  trains: 'Trains',
  log: 'What happened',
  nothingYet: 'Nothing yet.',
  scoresHead: { player: 'Player', routes: 'Routes', tickets: 'Tickets', line: 'Longest line', total: 'Total' },
  finalRound: 'Final round',
  broken: 'The lesson broke: a step did not match the rules. Please tell the person who runs the game.',
};

/** The links into the tutorial and the rules card from the other pages. */
export const HELP = {
  learn: 'New to the game? Learn in 5 minutes',
  howToPlay: 'How to play',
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

/** A plain message for each Lobby error, and for each reason a Room cannot be created. */
export const LOBBY_ERRORS: Record<LobbyErrorCode | 'roomExists' | 'tooManyRooms' | 'noAnswer' | 'badCode', string> = {
  badName: 'Type a name of 1 to 20 characters.',
  colorTaken: 'Another Guest has that colour. Choose a free one.',
  badColor: 'Choose one of the colours shown.',
  roomFull: 'This Room is full: all 4 Seats are taken.',
  notHost: 'Only the Host can do that.',
  notReady: 'Every Guest must be Ready before the Game starts.',
  tooFewPlayers: 'A Game needs at least 2 Players.',
  wrongStatus: 'You cannot do that now.',
  alreadyJoined: 'You already have a Seat in this Room.',
  notJoined: 'Take a Seat first: type your name and join.',
  noSuchSeat: 'That Seat is not in this Room.',
  hostCannotLeave: 'The Host stays in the Room.',
  roomExists: 'That Room exists already. Try again.',
  tooManyRooms: 'This server holds too many Rooms. Try again later.',
  noAnswer: 'The server did not answer. Try again.',
  badCode: 'A Room code has 6 letters and digits.',
};

/** What the Guest reads when the Room closes their Connection. */
export const GONE: Record<GoneReason, { title: string; text: string }> = {
  playing: { title: 'Game in progress', text: 'A Game runs in this Room now, and nobody new can join it. When it ends and the Players go back to the Lobby, open the Join link again.' },
  noRoom: { title: 'No such Room', text: 'No Room has this Room code. Check the Join link, or create a new Room.' },
  removed: { title: 'You left the Room', text: 'The Host removed your Seat. Open the Join link again to take a free Seat.' },
  left: { title: 'You left the Room', text: 'Your Seat is free now. Open the Join link again to take a Seat.' },
};

/** The name of each colour a Guest can choose, so colour alone never carries meaning. */
export const COLOR_NAMES: Record<string, string> = {
  '#0f9d9a': 'Teal', '#e0569b': 'Pink', '#8b5a2b': 'Brown', '#8cc63f': 'Lime', '#5b6b8c': 'Slate',
};

/** Every word of the front page and the Lobby. */
export const LOBBY = {
  appName: 'Rallare',
  frontTitle: 'Rallare online',
  frontIntro: 'Two to four Players, each on their own screen. The US Map, the real rules.',
  frontSteps: 'Create a Room and send the Join link to your friends. Each friend types their own name and chooses a colour. When everybody is Ready, you start the Game.',
  yourName: 'Your name',
  create: 'Create a Room',
  creating: 'Creating the Room...',
  haveCode: 'Have a Room code?',
  codeLabel: 'Room code',
  go: 'Open the Room',
  connecting: 'Connecting to the Room...',
  stillTrying: 'Still trying. Check your connection.',
  joinTitle: (code: string) => `Join Room ${code}`,
  joinIntro: 'Type your name to take a Seat. You choose your colour next.',
  join: 'Take a Seat',
  roomTitle: (code: string) => `Room ${code}`,
  seatCount: (taken: number, max: number) => `${taken}/${max} Seats`,
  joinLink: 'Join link',
  joinLinkHint: 'Send this link to your friends. It works until the Game starts.',
  copy: 'Copy',
  copyTitle: 'Copy the Join link',
  copied: 'Copied',
  host: 'Host',
  you: 'You',
  ready: 'Ready',
  notReady: 'Not ready',
  connected: 'Connected',
  notConnected: 'Not connected',
  emptySeat: 'Free Seat',
  remove: 'Remove',
  removeTitle: (name: string) => `Remove ${name} from the Room`,
  name: 'Name',
  colour: 'Colour',
  colourTaken: (colour: string, name: string) => `${colour}: ${name} has it`,
  setReady: 'I am Ready',
  setNotReady: 'I am not Ready',
  leave: 'Leave the Room',
  start: 'Start the Game',
  needPlayers: (min: number) => `Waiting for at least ${min} Players. Send the Join link.`,
  needReady: (names: string) => `Waiting for ${names} to be Ready.`,
  canStart: 'Everybody is Ready. Start when you like.',
  waitHost: (name: string) => `Waiting for ${name}, the Host, to start the Game.`,
  playAgain: 'Play again',
  backInLobby: 'The others went back to the Lobby of this Room.',
  newRoom: 'Create a new Room',
};

/** The rules numbers that the tutorial and Rules card words read, from the engine at run time. */
export function rulesNumbers(rules: RulesConfig = DEFAULT_RULES): RulesNumbers {
  return { rules, fixed: FIXED_RULES, colours: CARD_COLORS.length };
}
