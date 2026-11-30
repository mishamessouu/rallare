// Claim a Route. Issue #4.
import { fillMarket } from '../market.js';
import { endTurn } from '../turn.js';
import { fail, type ActionHandler } from './handler.js';
import { CARD_COLORS, type ApplyResult, type Card, type GameEvent, type GameState, type Hand, type PlayerState, type Route } from '../types.js';

/** With fewer Players than this, claiming one Route of a Double route closes the other. */
const PLAYERS_FOR_BOTH_DOUBLE_ROUTES = 4;
const CARDS: readonly Card[] = [...CARD_COLORS, 'wild'];

/**
 * Pay Train cards to take a Route: the cards go to the discard pile, one
 * Train piece goes on each slot, and the Route scores at once. Ends the Turn.
 */
export const claimRoute: ActionHandler<'claimRoute'> = (state, player, action) => {
  const me = state.players[player] as PlayerState;
  const route = state.map.routes.find(r => r.id === action.routeId);
  if (!route) return fail('noSuchRoute', `the Map has no Route ${action.routeId}`);
  if (state.claims[route.id] !== undefined) return fail('routeAlreadyClaimed', `Route ${route.id} is already claimed`);
  const closed = doubleRouteError(state, route, me.id);
  if (closed) return closed;
  if (me.trainPieces < route.length) {
    return fail('notEnoughTrainPieces', `Route ${route.id} needs ${route.length} Train pieces, you have ${me.trainPieces}`);
  }
  const paid = payment(action.cards);
  if (!paid) return fail('invalidCards', 'card counts must be whole numbers of 0 or more, for Train card colours only');
  const paymentError = checkPayment(route, paid, me.hand);
  if (paymentError) return paymentError;

  const points = state.rules.routePoints[route.length] ?? 0;
  const hand = { ...me.hand };
  const discard = state.discard.slice();
  for (const card of CARDS) {
    hand[card] -= paid[card];
    for (let i = 0; i < paid[card]; i++) discard.push(card);
  }
  const claimed: PlayerState = { ...me, hand, trainPieces: me.trainPieces - route.length, routeScore: me.routeScore + points };
  let next: GameState = {
    ...state,
    discard,
    players: state.players.map((p, i) => (i === player ? claimed : p)),
    claims: { ...state.claims, [route.id]: me.id },
  };
  const events: GameEvent[] = [{ type: 'routeClaimed', player: me.id, routeId: route.id, points }];
  // The paid cards can change the Market: a short Market fills up from them,
  // and a Market of 3 Wild cards that could not be avoided before may now reset.
  const piles = fillMarket(next, next.rules);
  next = { ...next, deck: piles.deck, discard: piles.discard, market: piles.market, rng: piles.rng };
  for (let i = 0; i < piles.resets; i++) events.push({ type: 'marketReset' });
  const end = endTurn(next);
  return { ok: true, state: end.state, events: [...events, ...end.events] };
};

/** One Player never holds both Routes of a pair, and with 2 or 3 Players the pair has one Route to give. */
function doubleRouteError(state: GameState, route: Route, me: string): ApplyResult | null {
  if (!route.parallel) return null;
  const owner = state.claims[route.parallel];
  if (owner === undefined) return null;
  if (owner === me) return fail('doubleRouteOwned', `you already hold ${route.parallel}, the other Route of this pair`);
  if (state.players.length < PLAYERS_FOR_BOTH_DOUBLE_ROUTES) {
    return fail('doubleRouteClosed', `with ${state.players.length} Players, ${route.id} closed when ${route.parallel} was claimed`);
  }
  return null;
}

/** The offered cards as a full Hand, or null if a count or a card name is not valid. */
function payment(cards: Partial<Hand>): Hand | null {
  // Actions arrive from the network as JSON, so check the shape too.
  if (typeof cards !== 'object' || cards === null) return null;
  const paid = Object.fromEntries(CARDS.map(c => [c, 0])) as Hand;
  for (const [card, count] of Object.entries(cards)) {
    if (!CARDS.includes(card as Card)) return null;
    if (count === undefined) continue;
    if (!Number.isSafeInteger(count) || count < 0) return null;
    paid[card as Card] = count;
  }
  return paid;
}

/** Cards equal to the length, all of one colour (the Route's, unless Grey) plus Wild cards, all in hand. */
function checkPayment(route: Route, paid: Hand, hand: Hand): ApplyResult | null {
  const total = CARDS.reduce((sum, c) => sum + paid[c], 0);
  if (total !== route.length) return fail('wrongCardCount', `Route ${route.id} needs ${route.length} Train cards, got ${total}`);
  const colours = CARD_COLORS.filter(c => paid[c] > 0);
  const fits = route.color === 'grey' ? colours.length <= 1 : colours.every(c => c === route.color);
  if (!fits) {
    const want = route.color === 'grey' ? 'cards of one colour' : `${route.color} cards`;
    return fail('wrongCardColor', `Route ${route.id} takes ${want} and Wild cards`);
  }
  if (CARDS.some(c => paid[c] > hand[c])) return fail('cardsNotInHand', 'you do not hold those Train cards');
  return null;
}
