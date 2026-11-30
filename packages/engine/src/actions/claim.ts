// Claim a Route. Issue #4.
import { CARDS, checkClaim } from '../claim-check.js';
import { fillMarket } from '../market.js';
import { endTurn } from '../turn.js';
import type { ActionHandler } from './handler.js';
import type { GameEvent, GameState, PlayerState } from '../types.js';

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
  const events: GameEvent[] = [{ type: 'routeClaimed', player: me.id, routeId: route.id, points }];
  // The paid cards can change the Market: a short Market fills up from them,
  // and a Market of 3 Wild cards that could not be avoided before may now reset.
  const piles = fillMarket(next, next.rules);
  next = { ...next, deck: piles.deck, discard: piles.discard, market: piles.market, rng: piles.rng };
  for (let i = 0; i < piles.resets; i++) events.push({ type: 'marketReset' });
  const end = endTurn(next);
  return { ok: true, state: end.state, events: [...events, ...end.events] };
};
