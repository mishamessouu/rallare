// The Message table: every word about the rules that the hot-seat table
// shows. One English entry for each Rule error code, and the log lines.
// The online pages add the words of the Room: the front page, the Lobby, and
// the Lobby errors (pillar 6).
import type { Card, RuleErrorCode } from '@rallare/engine';
import type { Gone, LobbyErrorCode } from '../online/protocol.js';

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
  marketReset: () => 'The Market showed 3 Wild cards, so it was dealt again.',
  claimed: (who: string, route: string, points: number) => `${who} claimed ${route} for ${points} ${points === 1 ? 'point' : 'points'}.`,
  ticketsDrawn: (who: string, count: number) => `${who} drew ${count} Destination ${count === 1 ? 'ticket' : 'tickets'}.`,
  ticketsKept: (who: string, count: number) => `${who} kept ${count} Destination ${count === 1 ? 'ticket' : 'tickets'}.`,
  finalRound: (who: string, at: number) => `${who} has ${at} or fewer Train pieces. The Final round starts: every Player gets one more Turn.`,
  skipped: (who: string) => `${who} could do nothing, so their Turn was skipped.`,
  ended: () => 'The Game is over.',
};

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
export const GONE: Record<Gone['reason'], { title: string; text: string }> = {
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
