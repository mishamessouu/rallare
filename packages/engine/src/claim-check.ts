// Whether a Player may claim a Route with these cards. Implementation, not
// interface: `claimRoute` uses it to judge an Action, and `endTurn` uses it to
// find out whether a Player can act at all.
import { CARD_COLORS, type Action, type Card, type GameState, type Hand, type PlayerState, type Route, type RuleError, type RuleErrorCode } from './types.js';

/** With fewer Players than this, claiming one Route of a Double route closes the other. */
const PLAYERS_FOR_BOTH_DOUBLE_ROUTES = 4;
export const CARDS: readonly Card[] = [...CARD_COLORS, 'wild'];

export type ClaimCheck = { ok: true; route: Route; paid: Hand } | { ok: false; error: RuleError };

const refuse = (code: RuleErrorCode, message: string): ClaimCheck => ({ ok: false, error: { code, message } });

export function checkClaim(state: GameState, player: number, routeId: string, cards: Partial<Hand>): ClaimCheck {
  const me = state.players[player] as PlayerState;
  const route = state.map.routes.find(r => r.id === routeId);
  if (!route) return refuse('noSuchRoute', `the Map has no Route ${routeId}`);
  const unavailable = routeError(state, route, me);
  if (unavailable) return unavailable;
  const paid = payment(cards);
  if (!paid) return refuse('invalidCards', 'card counts must be whole numbers of 0 or more, for Train card colours only');
  return checkPayment(route, paid, me.hand) ?? { ok: true, route, paid };
}

function routeError(state: GameState, route: Route, me: PlayerState): ClaimCheck | null {
  if (state.claims[route.id] !== undefined) return refuse('routeAlreadyClaimed', `Route ${route.id} is already claimed`);
  const closed = doubleRouteError(state, route, me.id);
  if (closed) return closed;
  if (me.trainPieces < route.length) {
    return refuse('notEnoughTrainPieces', `Route ${route.id} needs ${route.length} Train pieces, you have ${me.trainPieces}`);
  }
  return null;
}

/** True if this Player can pay for some open Route right now. */
export function canClaimAny(state: GameState, player: number): boolean {
  return !claimChoices(state, state.players[player]!).next().done;
}

export function* claimChoices(state: GameState, me: PlayerState): Generator<Extract<Action, { type: 'claimRoute' }>> {
  for (const route of state.map.routes) {
    if (routeError(state, route, me)) continue;
    if (me.hand.wild >= route.length) yield { type: 'claimRoute', routeId: route.id, cards: { wild: route.length } };
    const colours = route.color === 'grey' ? CARD_COLORS : [route.color];
    const minimum = Math.max(1, route.length - me.hand.wild);
    for (const colour of colours) {
      const maximum = Math.min(route.length, me.hand[colour]);
      for (let count = minimum; count <= maximum; count++) {
        const wild = route.length - count;
        const cards = wild ? { [colour]: count, wild } : { [colour]: count };
        yield { type: 'claimRoute', routeId: route.id, cards };
      }
    }
  }
}

/** One Player never holds both Routes of a pair, and with 2 or 3 Players the pair has one Route to give. */
function doubleRouteError(state: GameState, route: Route, me: string): ClaimCheck | null {
  if (!route.parallel) return null;
  const owner = state.claims[route.parallel];
  if (owner === undefined) return null;
  if (owner === me) return refuse('doubleRouteOwned', `you already hold ${route.parallel}, the other Route of this pair`);
  if (state.players.length < PLAYERS_FOR_BOTH_DOUBLE_ROUTES) {
    return refuse('doubleRouteClosed', `with ${state.players.length} Players, ${route.id} closed when ${route.parallel} was claimed`);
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
function checkPayment(route: Route, paid: Hand, hand: Hand): ClaimCheck | null {
  const total = CARDS.reduce((sum, c) => sum + paid[c], 0);
  if (total !== route.length) return refuse('wrongCardCount', `Route ${route.id} needs ${route.length} Train cards, got ${total}`);
  const colours = CARD_COLORS.filter(c => paid[c] > 0);
  const fits = route.color === 'grey' ? colours.length <= 1 : colours.every(c => c === route.color);
  if (!fits) {
    const want = route.color === 'grey' ? 'cards of one colour' : `${route.color} cards`;
    return refuse('wrongCardColor', `Route ${route.id} takes ${want} and Wild cards`);
  }
  if (CARDS.some(c => paid[c] > hand[c])) return refuse('cardsNotInHand', 'you do not hold those Train cards');
  return null;
}
