// The Message table: every word about the rules that the hot-seat table
// shows. One English entry for each Rule error code, and the log lines.
import type { Card, RuleErrorCode } from '@rallare/engine';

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
