// The Message table (docs/pillars.md, pillar 6): every word the Board shows.
// Components never hold text of their own; they call into this table.
// English first. A Swedish table goes next to `en` with the same shape.
import type { Card, RouteColor, RuleErrorCode } from '@rallare/engine';
import type { Gone, LobbyErrorCode } from '../../hotseat/online/protocol.js';
import type { ViewId } from './board/views.js';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const en = {
  game: 'Railyroad',
  look: 'Claytable',
  tabYourTurn: 'Your Turn',
  tabWaiting: (who: string) => `Waiting for ${who}`,
  tabEnded: 'Final scores',
  tabLobby: (code: string) => `Room ${code}`,
  tab: (what: string, game: string) => `${what} | ${game}`,

  noSeatTitle: 'No Room',
  noSeat: 'Open a Room link or start a new Room from the front page.',
  backHome: 'Go to the front page',
  connecting: 'Connecting to your Room...',
  stillConnecting: 'Still trying. If this lasts, ask the Host for the Room link again.',
  reconnecting: 'Connection lost. Reconnecting...',
  notConnected: 'Not connected. Wait a moment and try again.',
  badMessage: 'The server did not understand that.',
  noSeatError: 'This Seat link is not valid.',

  // Room Lobby & Join screens
  roomTitle: (code: string) => `Room ${code}`,
  seatCount: (taken: number, max: number) => `${taken} / ${max} Players`,
  joinSubtitle: 'Enter your name to take a Seat at the Claytable.',
  alreadyInRoom: (names: string) => `Already in this Room: ${names}`,
  yourName: 'Your name',
  namePlaceholder: 'Type your name',
  joinRoom: 'Join the Room',
  saveName: 'Save',
  copyLink: 'Copy Join link',
  copiedLink: 'Copied! Send this link to your friends',
  inviteHint: 'Share this single link. Friends pick their own name and colour.',
  hostBadge: 'Host',
  youBadge: 'You',
  readyBadge: 'Ready',
  notReadyBadge: 'Not ready',
  openSeat: 'Open Seat',
  removeSeat: 'Remove',
  chooseColor: 'Your clay colour',
  colorTaken: (who: string) => `Taken by ${who}`,
  markReady: 'I am ready',
  readyDone: 'Ready ✓',
  startGame: 'Start the Game',
  leaveRoom: 'Leave Room',
  lobbyNeedPlayers: (min: number) => `Waiting for at least ${min} Players to join.`,
  lobbyWaitingReady: (who: string) => `Waiting for ${who} to click Ready.`,
  lobbyAllReady: 'Everyone is ready — start whenever you like!',
  lobbyWaitingHost: (host: string) => `Waiting for ${host} to start the Game.`,
  lobbyGetReady: 'Pick your colour, then click Ready when you are set.',

  // Beginner onboarding & Help
  learnBannerTitle: 'First time playing Railyroad?',
  learnBannerBody: 'Try the 5-minute interactive tutorial in a new tab — your Room stays right here.',
  learnButton: '5-min Interactive Tutorial ↗',
  quickStartTitle: 'How to win in 30 seconds',
  quickStartSteps: [
    'Collect matching Train cards from the Market or Deck.',
    'Claim glowing Routes on the 3D map to build clay railways and score points.',
    'Connect the two Cities on each secret Destination ticket before the Game ends.',
  ],
  rulesButton: 'Rules',
  rulesModalTitle: 'How to play Railyroad',
  rulesClose: 'Close',
  tutorialLink: 'Open 5-min Interactive Tutorial ↗',

  // Gone reasons
  goneTitle: {
    noRoom: 'Room not found',
    playing: 'Game already in progress',
    removed: 'Removed from Room',
    left: 'You left the Room',
  } satisfies Record<Gone['reason'], string>,
  goneBody: {
    noRoom: 'No Room matches this code. Ask the Host for the Join link again.',
    playing: 'A Game is already running in this Room and you do not hold a Seat in it.',
    removed: 'The Host removed your Seat from the Lobby.',
    left: 'You left this Room. Open the Join link again if you want to return.',
  } satisfies Record<Gone['reason'], string>,

  // Lobby errors
  lobbyErrors: {
    badName: 'Enter a name with 1 to 20 letters or numbers.',
    colorTaken: 'Another Player already picked that colour.',
    badColor: 'Pick one of the colours shown.',
    roomFull: 'This Room already has 4 Players.',
    notHost: 'Only the Host can do that.',
    notReady: 'Every Player must be Ready before the Game starts.',
    tooFewPlayers: 'You need at least 2 Players to start.',
    wrongStatus: 'You cannot do that right now.',
    alreadyJoined: 'You already have a Seat in this Room.',
    notJoined: 'Join the Room first.',
    noSuchSeat: 'That Seat is not in this Room.',
    hostCannotLeave: 'The Host cannot leave the Room.',
  } satisfies Record<LobbyErrorCode, string>,

  // Turn header & cues
  yourTurn: 'Your Turn',
  yourChoice: 'Choose tickets',
  waitingFor: (who: string) => `Waiting for ${who}`,
  theOthers: 'the others',
  and: (names: string[]) => names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`,
  finalRound: (turns: number) => `Final round: ${plural(turns, 'Turn', 'Turns')} left`,
  lastMove: (text: string) => `Last: ${text}`,
  instruction: {
    tickets: 'Pick your secret Destination tickets. Completed tickets add points; unfinished tickets subtract points!',
    turn: 'Pick 1 action: Draw 2 Train cards below, claim a glowing Route on the map, or draw new Tickets.',
    second: 'Take 1 more Train card from the Deck or a non-Wild Market card.',
    claim: 'Review the cards to pay, then confirm your Claim.',
    wait: 'Hover or click a ticket on the right to plan your next Route.',
    ended: 'The Game is over.',
  },
  turnClaimCount: (n: number) => n === 0 ? 'No routes claimable yet — draw cards' : `${plural(n, 'route', 'routes')} ready to claim`,
  claimableListTitle: 'Claimable Routes',
  claimableListHint: 'Hover to light on the map, click to claim:',
  routePtsShort: (pts: number) => `+${pts} pts`,

  // Toasts
  toastTicketDone: (a: string, b: string, pts: number) => `Ticket connected! ${a} to ${b} (+${pts} pts)`,
  toastFinalRound: 'Final round! Every Player gets one last Turn.',

  // Market & Hand
  market: 'Market',
  deck: 'Deck',
  deckCount: (n: number) => plural(n, 'card', 'cards'),
  secondCard: 'Take 1 more',
  takeCard: (card: string) => `Take this ${card} card`,
  takeWildTurn: 'Take Wild card (uses your whole Turn — 1 card instead of 2)',
  wildBlockedSecond: 'A face-up Wild cannot be your 2nd card',
  wildFullTurnTag: 'Full turn',
  wildNotSecondTag: 'Not 2nd',
  drawDeck: 'Draw a face-down card from the Deck',
  drawTickets: 'Draw Tickets',
  ticketsLeft: (n: number) => `${n} left`,
  hand: 'Your Train cards',
  handEmpty: 'No Train cards yet.',
  trainsLeft: (n: number) => plural(n, 'Train piece', 'Train pieces') + ' left',
  newCards: (n: number) => `+${n}`,
  newCardsTitle: 'New this Turn',

  // Tickets
  tickets: 'Destination tickets',
  ticketsNone: 'None kept yet.',
  ticketsHint: 'Hover or click a ticket to glow its path on the map.',
  ticketDone: 'Connected',
  ticketOpen: 'Not connected yet',
  ticketPoints: (n: number) => plural(n, 'point', 'points'),
  ticketName: (a: string, b: string) => `${a} to ${b}`,

  pathConnected: 'Connected! Your Routes link these Cities.',
  pathNeeds: (routes: number, pieces: number) => `Needs ${plural(routes, 'more Route', 'more Routes')}: ${plural(pieces, 'Train piece', 'Train pieces')}.`,
  pathShort: (have: number) => `You have only ${plural(have, 'Train piece', 'Train pieces')} left.`,
  pathBlocked: 'No way left: other Players hold every way between these Cities.',
  pinTicket: 'Click to keep its glowing path lit on the Map',

  startingTickets: 'Your starting Destination tickets',
  newTickets: 'New Destination tickets',
  keepAtLeast: (n: number) => `Keep at least ${n}. Unfinished tickets lose their points at the end.`,
  keepNeedMore: (n: number) => `Select at least ${plural(n, 'ticket', 'tickets')}`,
  keep: (n: number) => `Keep ${plural(n, 'ticket', 'tickets')}`,

  // Claiming
  routeName: (a: string, b: string) => `${a} to ${b}`,
  claimTitle: (route: string) => `Claim ${route}`,
  routeFacts: (length: number, color: string, points: number) =>
    `Length ${length}, ${color}. Scores ${plural(points, 'point', 'points')}.`,
  greyRoute: 'Grey (any one colour)',
  payWith: 'Pay with',
  claim: 'Claim this Route',
  cancel: 'Cancel',
  canClaim: 'Click to claim this Route!',
  claimedBy: (who: string) => `Claimed by ${who}`,

  // Scoreboard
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

  // Log
  log: 'What happened',
  logEmpty: 'Game started.',

  // Camera views & controls
  views: {
    full: 'Full Map',
    west: 'West',
    central: 'Central',
    east: 'East',
    top: 'Top-Down',
  } satisfies Record<ViewId, string>,
  shortViews: {
    full: 'All',
    west: 'W',
    central: 'Mid',
    east: 'E',
    top: 'Top',
  } satisfies Record<ViewId, string>,
  viewTitle: (name: string, key: string) => `${name} view (press ${key})`,
  labelsAll: 'Labels: Full',
  labelsCompact: 'Labels: Compact',
  shortLabelsAll: 'Labels',
  shortLabelsCompact: 'Mini',
  labelsToggleTitle: 'Switch City label size (press L)',
  soundOn: 'Sound: On',
  soundOff: 'Sound: Off',
  soundToggleTitle: 'Toggle turn chime sound',
  resetView: 'Reset view',
  skipHint: 'Click the board to skip',
  stats: (fps: number, calls: number) => `${fps} FPS / ${calls} CALLS`,

  // Mobile dock tabs & compact labels
  tabPlay: 'Play',
  tabTickets: 'Tickets',
  tabScores: 'Scores',
  tabHideDock: 'Map',
  tabShowDock: 'Cards',
  shortTrains: (n: number) => `${n} trains`,
  shortDrawTickets: 'Tickets',
  shortClaimable: (n: number) => n === 0 ? '0 claims' : `${n} ready`,

  // End screen
  winner: (name: string) => `${name} wins!`,
  sharedWin: (names: string[]) => `Shared win: ${names.join(' and ')}`,
  endFacts: (turns: number, seed?: number) =>
    seed !== undefined ? `${plural(turns, 'Turn', 'Turns')} · Seed ${seed}` : `${plural(turns, 'Turn', 'Turns')}`,
  colRank: 'Rank',
  colRoutes: 'Routes',
  colTicketPoints: 'Destination tickets',
  colLongest: 'Longest line',
  colTotal: 'Total',
  showBoard: 'Inspect final board',
  showScores: 'Show final scores',
  playAgain: 'Play again (back to Lobby)',
  backToLobby: 'Back to Lobby',
  waitingAgain: 'Waiting for the Host to start another Game...',
  board2d: '2D board',

  playerColors: {
    '#0f9d9a': 'Teal',
    '#e0569b': 'Rose',
    '#8b5a2b': 'Copper',
    '#8cc63f': 'Lime',
    '#5b6b8c': 'Slate',
  } as Record<string, string>,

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
