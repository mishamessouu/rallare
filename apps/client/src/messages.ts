// The Message table (docs/pillars.md, pillar 6): every word the Board shows.
// Components never hold text of their own; they call into this table.
// English first. A Swedish table goes next to `en` with the same shape.
import type { Card, RouteColor, RuleErrorCode } from '@rallare/engine';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const en = {
  game: 'Railyroad',
  look: 'Claytable',
  tabYourTurn: 'Your Turn',
  tabWaiting: (who: string) => `Waiting for ${who}`,
  tabEnded: 'Final scores',
  tab: (what: string, game: string) => `${what} | ${game}`,

  noSeatTitle: 'No Seat',
  noSeat: 'Open the link the Host sent you.',
  connecting: 'Connecting to your Seat...',
  stillConnecting: 'Still trying. If this lasts, ask the Host for your link again.',
  reconnecting: 'Connection lost. Reconnecting...',
  notConnected: 'Not connected. Wait a moment and try again.',
  badMessage: 'The server did not understand that.',
  noSeatError: 'This Seat link is not valid.',

  yourTurn: 'Your Turn',
  yourChoice: 'Your choice',
  waitingFor: (who: string) => `Waiting for ${who}`,
  theOthers: 'the others',
  and: (names: string[]) => names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`,
  finalRound: (turns: number) => `Final round: ${plural(turns, 'Turn', 'Turns')} left`,
  instruction: {
    tickets: 'Choose the Destination tickets you keep.',
    turn: 'Draw 2 Train cards, claim a lit Route, or draw Destination tickets.',
    second: 'Take your second Train card: from the Deck, or a Market card that is not Wild.',
    claim: 'Choose the cards to pay, then claim the Route.',
    wait: 'Plan your next Claim while you wait.',
    ended: 'The Game is over.',
  },

  market: 'Market',
  deck: 'Deck',
  deckCount: (n: number) => plural(n, 'card', 'cards'),
  secondCard: 'Second card',
  takeCard: (card: string) => `Take this ${card} card`,
  drawDeck: 'Draw the top card of the Deck',
  drawTickets: 'Draw Destination tickets',
  ticketsLeft: (n: number) => `${n} left`,
  hand: 'Your Train cards',
  handEmpty: 'No Train cards yet.',
  trainsLeft: (n: number) => plural(n, 'Train piece', 'Train pieces') + ' left',
  newCards: (n: number) => `+${n}`,
  newCardsTitle: 'New this Turn',

  tickets: 'Destination tickets',
  ticketsNone: 'None kept yet.',
  ticketDone: 'Connected',
  ticketOpen: 'Not connected yet',
  ticketPoints: (n: number) => plural(n, 'point', 'points'),
  ticketName: (a: string, b: string) => `${a} to ${b}`,

  pathConnected: 'Your Routes connect these Cities.',
  pathNeeds: (routes: number, pieces: number) => `Needs ${plural(routes, 'more Route', 'more Routes')}: ${plural(pieces, 'Train piece', 'Train pieces')}.`,
  pathShort: (have: number) => `You have only ${plural(have, 'Train piece', 'Train pieces')} left.`,
  pathBlocked: 'No way left: other Players hold every way between these Cities.',
  pinTicket: 'Click to keep its way lit on the Map',

  startingTickets: 'Your starting Destination tickets',
  newTickets: 'New Destination tickets',
  keepAtLeast: (n: number) => `Keep at least ${n}. Point at a ticket to see its Cities on the Map.`,
  keep: (n: number) => `Keep ${plural(n, 'ticket', 'tickets')}`,

  routeName: (a: string, b: string) => `${a} to ${b}`,
  claimTitle: (route: string) => `Claim ${route}`,
  routeFacts: (length: number, color: string, points: number) =>
    `Length ${length}, ${color}. Scores ${plural(points, 'point', 'points')}.`,
  greyRoute: 'Grey: any one colour',
  payWith: 'Pay with',
  claim: 'Claim this Route',
  cancel: 'Cancel',
  canClaim: 'You can claim this Route.',
  claimedBy: (who: string) => `Claimed by ${who}`,

  players: 'Players',
  colPlayer: 'Player',
  colPoints: 'Pts',
  colTrains: 'Trains',
  colCards: 'Cards',
  colTickets: 'Tickets',
  colLine: 'Line',
  colPointsTitle: 'Route points so far',
  colTrainsTitle: 'Train pieces left',
  colCardsTitle: 'Train cards in hand',
  colTicketsTitle: 'Destination tickets kept',
  colLineTitle: 'Longest line',
  connected: 'Connected',
  notConnectedSeat: 'Not connected',
  turnMark: 'Their Turn',
  you: 'you',

  log: 'What happened',
  logEmpty: 'Nothing yet.',

  resetView: 'Reset view',
  skipHint: 'Click the board to skip',
  stats: (fps: number, calls: number) => `${fps} FPS / ${calls} CALLS`,

  winner: (name: string) => `${name} wins`,
  sharedWin: (names: string[]) => `Shared win: ${names.join(' and ')}`,
  endFacts: (turns: number, seed: number) => `${plural(turns, 'Turn', 'Turns')}. Seed ${seed}.`,
  colRank: 'Rank',
  colRoutes: 'Routes',
  colTicketPoints: 'Destination tickets',
  colLongest: 'Longest line',
  colTotal: 'Total',
  showBoard: 'Show the board',
  showScores: 'Show the scores',
  board2d: 'Open the 2D board',

  cards: {
    red: 'red', orange: 'orange', yellow: 'yellow', green: 'green', blue: 'blue',
    purple: 'purple', black: 'black', white: 'white', wild: 'Wild',
  } satisfies Record<Card, string>,
  routeColors: {
    red: 'red', orange: 'orange', yellow: 'yellow', green: 'green', blue: 'blue',
    purple: 'purple', black: 'black', white: 'white', grey: 'Grey',
  } satisfies Record<RouteColor, string>,

  /** A plain message for each Rule error. The type makes a missing code a compile error. */
  ruleErrors: {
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
  } satisfies Record<RuleErrorCode, string>,
};

export type Messages = typeof en;

/** The table in use. One language for now. */
export const t: Messages = en;
