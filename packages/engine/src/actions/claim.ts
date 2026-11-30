// Claim a Route. Issue #4.
import { CARDS, checkClaim } from '../claim-check.js';
import { fillMarket } from '../market.js';
import { endTurn } from '../turn.js';
import type { ActionHandler } from './handler.js';
import type { GameState, PlayerState } from '../types.js';

/**
 * Pay Train cards to take a Route: the cards go to the discard pile, one
 * Train piece goes on each slot, and the Route scores at once. Ends the Turn.
 */
export const claimRoute: ActionHandler<'claimRoute'> = (state, player, action) => {
  const check = checkClaim(state, player, action.routeId, action.cards);
  if (!check.ok) return check;
  const { route, paid } = check;
  const me = state.players[player] as PlayerState;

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
  const events = [{ type: 'routeClaimed', player: me.id, routeId: route.id, points } as const];
  // A Market left short by an empty Deck and discard pile fills up again from the paid cards.
  if (next.market.length < next.rules.marketSize) {
    const piles = fillMarket(next, next.rules);
    next = { ...next, deck: piles.deck, discard: piles.discard, market: piles.market, rng: piles.rng };
  }
  const end = endTurn(next);
  return { ok: true, state: end.state, events: [...events, ...end.events] };
};
