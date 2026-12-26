// A simple, fixed way to play, for the "skip ahead" part of the tutorial.
// It is not a Bot for real Games: it only has to play a believable Game to
// the Final round, the same way every time. Every Action it picks goes
// through `apply`, so it never plays an illegal move.
import { apply, CARD_COLORS, type Action, type CardColor, type GameState, type PlayerId, type Route, type RuleErrorCode } from '@rallare/engine';

const CLOSED: RuleErrorCode[] = ['routeAlreadyClaimed', 'doubleRouteClosed', 'doubleRouteOwned'];

/** Wait for this many Train cards before a Claim that does not help a Destination ticket. */
const HAND_TO_CLAIM_ANY = 8;

/** The Action this policy takes for the Player whose Turn it is. Null when the Game has ended. */
export function autoAction(state: GameState): { player: PlayerId; action: Action } | null {
  if (state.phase === 'ended') return null;
  const me = state.players[state.current]!;
  const player = me.id;
  if (me.pendingTickets.length > 0) {
    // Keep only what the rules ask for: the first ones in the drawn order.
    const min = Math.min(state.rules.ticketDraw.keepAtLeast, me.pendingTickets.length);
    return { player, action: { type: 'keepTickets', ticketIds: me.pendingTickets.slice(0, min) } };
  }
  const wanted = wantedRoutes(state, player);
  const handSize = Object.values(me.hand).reduce((n, c) => n + c, 0);
  if (state.drawsThisTurn === 0) {
    const claims = state.map.routes
      .filter((r) => wanted.has(r.id) || handSize >= HAND_TO_CLAIM_ANY)
      .map((r) => ({ r, cards: cheapestPayment(state, player, r) }))
      .filter((c): c is { r: Route; cards: Action & { type: 'claimRoute' } } => c.cards !== null)
      .sort((x, y) => Number(wanted.has(y.r.id)) - Number(wanted.has(x.r.id)) || y.r.length - x.r.length);
    if (claims[0]) return { player, action: claims[0].cards };
  }
  // Draw: a Market card in a colour a wanted Route needs, else the Deck.
  const colours = new Set(state.map.routes.filter((r) => wanted.has(r.id)).map((r) => r.color));
  const index = state.market.findIndex((c) => c !== 'wild' && colours.has(c));
  if (index >= 0) return { player, action: { type: 'drawMarket', index } };
  if (state.deck.length > 0 || state.discard.length > 0) return { player, action: { type: 'drawDeck' } };
  const any = state.market.findIndex((_, i) => apply(state, player, { type: 'drawMarket', index: i }).ok);
  if (any >= 0) return { player, action: { type: 'drawMarket', index: any } };
  return { player, action: { type: 'drawTickets' } };
}

/** True if this Player can pay for some Route now. */
export function canClaimAnyRoute(state: GameState, player: PlayerId): boolean {
  return state.map.routes.some((r) => cheapestPayment(state, player, r) !== null);
}

/** The payment with the fewest Wild cards that `apply` accepts, as an Action, or null. */
function cheapestPayment(state: GameState, player: PlayerId, route: Route): (Action & { type: 'claimRoute' }) | null {
  const me = state.players.find((p) => p.id === player)!;
  const colours: CardColor[] = route.color === 'grey' ? [...CARD_COLORS] : [route.color];
  const options: { wild: number; action: Action & { type: 'claimRoute' } }[] = [];
  for (const c of colours) {
    const own = Math.min(me.hand[c], route.length);
    const wild = route.length - own;
    if (wild > me.hand.wild) continue;
    const action = { type: 'claimRoute' as const, routeId: route.id, cards: wild > 0 ? { [c]: own, wild } : { [c]: own } };
    if (apply(state, player, action).ok) options.push({ wild, action });
  }
  options.sort((a, b) => a.wild - b.wild);
  return options[0]?.action ?? null;
}

/** The open Routes on the shortest path of each Destination ticket the Player has not finished. */
function wantedRoutes(state: GameState, player: PlayerId): Set<string> {
  const wanted = new Set<string>();
  const me = state.players.find((p) => p.id === player)!;
  for (const id of me.tickets) {
    const t = state.map.tickets.find((x) => x.id === id);
    if (!t) continue;
    for (const r of shortestPath(state, player, t.a, t.b)) wanted.add(r);
  }
  return wanted;
}

/** Route ids of the cheapest path, where the Player's own Routes cost nothing and closed Routes are walls. */
function shortestPath(state: GameState, player: PlayerId, from: string, to: string): string[] {
  const usable = state.map.routes.filter((r) => {
    const owner = state.claims[r.id];
    if (owner !== undefined) return owner === player;
    // Ask the Rules with an empty payment: only a closed Route fails before the payment check.
    const result = apply(state, player, { type: 'claimRoute', routeId: r.id, cards: {} });
    return result.ok || !CLOSED.includes(result.error.code);
  });
  const dist = new Map<string, number>([[from, 0]]);
  const via = new Map<string, { city: string; route: string }>();
  const open = new Set([from]);
  while (open.size > 0) {
    const city = [...open].reduce((a, b) => ((dist.get(a) ?? Infinity) <= (dist.get(b) ?? Infinity) ? a : b));
    open.delete(city);
    if (city === to) break;
    for (const r of usable) {
      const other = r.a === city ? r.b : r.b === city ? r.a : null;
      if (other === null) continue;
      const cost = (dist.get(city) ?? 0) + (state.claims[r.id] === player ? 0 : r.length);
      if (cost < (dist.get(other) ?? Infinity)) {
        dist.set(other, cost);
        via.set(other, { city, route: r.id });
        open.add(other);
      }
    }
  }
  const path: string[] = [];
  for (let at = to; via.has(at); at = via.get(at)!.city) {
    const step = via.get(at)!;
    if (state.claims[step.route] !== player) path.push(step.route);
  }
  return via.has(to) || from === to ? path : [];
}
