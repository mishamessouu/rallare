// The cards the Board proposes for a Claim. The Board holds no rules: every
// payment here is one that `apply` accepted on the current Game state.
import { apply, CARD_COLORS, type CardColor, type GameState, type Hand, type PlayerId, type Route } from '@rallare/engine';

export interface Payment {
  /** The one colour paid, or null for a payment of Wild cards only. */
  color: CardColor | null;
  colorCount: number;
  wild: number;
  cards: Partial<Hand>;
}

/**
 * Every payment for this Route that `apply` accepts now, best first: the
 * fewest Wild cards, then (for a Grey route) the colour the Player holds
 * least of, so larger sets stay in hand for later Routes.
 */
export function paymentOptions(state: GameState, player: PlayerId, route: Route): Payment[] {
  const me = state.players.find((p) => p.id === player);
  if (!me) return [];
  const colors: CardColor[] = route.color === 'grey' ? [...CARD_COLORS] : [route.color];
  const candidates: Payment[] = [];
  for (const color of colors) {
    for (let wild = 0; wild < route.length; wild++) {
      const colorCount = route.length - wild;
      // Skip what the hand cannot hold: a shortcut, `apply` still decides.
      if (me.hand[color] < colorCount || me.hand.wild < wild) continue;
      const cards: Partial<Hand> = wild > 0 ? { [color]: colorCount, wild } : { [color]: colorCount };
      candidates.push({ color, colorCount, wild, cards });
    }
  }
  if (me.hand.wild >= route.length) {
    candidates.push({ color: null, colorCount: 0, wild: route.length, cards: { wild: route.length } });
  }
  const legal = candidates.filter((p) => apply(state, player, { type: 'claimRoute', routeId: route.id, cards: p.cards }).ok);
  return legal.sort((x, y) => x.wild - y.wild
    || (x.color && y.color ? me.hand[x.color] - me.hand[y.color] : 0)
    || CARD_COLORS.indexOf(x.color ?? 'red') - CARD_COLORS.indexOf(y.color ?? 'red'));
}

/**
 * The payment to try when no payment works, so that `apply` can say why:
 * the colour the Player holds most of, topped up with Wild cards.
 */
export function bestTry(state: GameState, player: PlayerId, route: Route): Partial<Hand> {
  const me = state.players.find((p) => p.id === player);
  if (!me) return {};
  const colors: CardColor[] = route.color === 'grey' ? [...CARD_COLORS] : [route.color];
  const color = colors.reduce((best, c) => (me.hand[c] > me.hand[best] ? c : best), colors[0] as CardColor);
  const own = Math.min(me.hand[color], route.length);
  return { [color]: own, wild: Math.min(me.hand.wild, route.length - own) };
}
