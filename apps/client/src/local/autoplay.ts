// A simple, fixed way to play, for the other Players of a local Game: the
// tutorial and the sandbox page. It is not a Bot for real Games: it only has
// to play a sensible Game to the end, the same way every time. Every Action it
// picks goes through `apply`, so it never plays an illegal move.
import { apply, CARD_COLORS, type Action, type Card, type CardColor, type GameState, type PlayerId, type PlayerState, type Route, type RuleErrorCode, type TicketId } from '@rallare/engine';

const CLOSED: RuleErrorCode[] = ['routeAlreadyClaimed', 'doubleRouteClosed', 'doubleRouteOwned'];

/** With no Destination ticket to work on, claim a Route this long, or any Route once the hand is this big. */
const LONG_ROUTE = 4;
const BIG_HAND = 10;
/** Draw more Destination tickets only with this many Train pieces left. */
const PIECES_FOR_MORE_TICKETS = 16;
/** Keep a ticket the rules do not force when it costs at most this many more Train pieces for each point. */
const PIECES_PER_POINT = 0.6;

/** The Action this policy takes for the Player whose Turn it is. Null when the Game has ended. */
export function autoAction(state: GameState): { player: PlayerId; action: Action } | null {
  if (state.phase === 'ended') return null;
  const me = state.players[state.current]!;
  const player = me.id;
  if (me.pendingTickets.length > 0) return { player, action: { type: 'keepTickets', ticketIds: chooseTickets(state, player) } };

  const wanted = plan(state, me, me.tickets).routes;
  const working = wanted.length > 0;
  if (state.drawsThisTurn === 0) {
    const handSize = Object.values(me.hand).reduce((n, c) => n + c, 0);
    const targets = working
      ? wanted
      : state.map.routes.filter((r) => r.length >= LONG_ROUTE || handSize >= BIG_HAND || me.trainPieces < LONG_ROUTE || state.phase === 'finalRound');
    const claim = bestClaim(state, player, targets)
      ?? (state.phase === 'finalRound' ? bestClaim(state, player, state.map.routes) : null);
    if (claim) return { player, action: claim };
    const moreTickets = !working && state.phase === 'playing' && me.trainPieces >= PIECES_FOR_MORE_TICKETS && state.ticketPile.length > 0;
    if (moreTickets) return { player, action: { type: 'drawTickets' } };
  }
  return { player, action: draw(state, me, wanted) };
}

/**
 * The pending Destination tickets this policy keeps: the cheapest ones to
 * connect for their points, and an extra one only when it is nearly on the way.
 */
export function chooseTickets(state: GameState, player: PlayerId): TicketId[] {
  const me = state.players.find((p) => p.id === player)!;
  const rule = state.phase === 'choosingTickets' ? state.rules.startingTickets : state.rules.ticketDraw;
  const min = Math.min(rule.keepAtLeast, me.pendingTickets.length);
  const points = (id: TicketId) => state.map.tickets.find((t) => t.id === id)?.points ?? 0;
  const kept: TicketId[] = [];
  let left = me.pendingTickets.slice();
  while (left.length > 0) {
    const before = plan(state, me, [...me.tickets, ...kept]).pieces;
    const ranked = left
      .map((id) => {
        const after = plan(state, me, [...me.tickets, ...kept, id]);
        return { id, cost: after.done.has(id) ? (after.pieces - before) / points(id) : Infinity };
      })
      .sort((a, b) => a.cost - b.cost || points(a.id) - points(b.id));
    const best = ranked[0]!;
    if (kept.length >= min && best.cost > PIECES_PER_POINT) break;
    kept.push(best.id);
    left = left.filter((id) => id !== best.id);
  }
  return kept;
}

/** The best Claim among these Routes the Player can pay for: the longest, then the fewest Wild cards. */
function bestClaim(state: GameState, player: PlayerId, routes: Route[]): Action | null {
  const claims = routes
    .map((r) => ({ length: r.length, action: cheapestPayment(state, player, r) }))
    .filter((c) => c.action !== null)
    .sort((a, b) => b.length - a.length || (a.action!.cards.wild ?? 0) - (b.action!.cards.wild ?? 0));
  return claims[0]?.action ?? null;
}

/** Draw a Market card that a wanted Route still needs, else a card from the Deck. */
function draw(state: GameState, me: PlayerState, wanted: Route[]): Action {
  const needs = new Set<Card>();
  for (const r of wanted) {
    const color = r.color === 'grey' ? CARD_COLORS.reduce((a, b) => (me.hand[b] > me.hand[a] ? b : a)) : r.color;
    if (me.hand[color] < r.length) needs.add(color);
  }
  const index = state.market.findIndex((c) => needs.has(c));
  if (index >= 0) return { type: 'drawMarket', index };
  if (state.deck.length > 0 || state.discard.length > 0) return { type: 'drawDeck' };
  const any = state.market.findIndex((_, i) => apply(state, me.id, { type: 'drawMarket', index: i }).ok);
  if (any >= 0) return { type: 'drawMarket', index: any };
  // Nothing left to draw: claim whatever fits, or take Destination tickets.
  return bestClaim(state, me.id, state.map.routes) ?? { type: 'drawTickets' };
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

/**
 * The open Routes that connect these Destination tickets, the big tickets
 * first. A Route planned for one ticket is free for the next. Tickets that
 * no longer fit the Train pieces left are given up.
 */
function plan(state: GameState, me: PlayerState, tickets: TicketId[]): { routes: Route[]; pieces: number; done: Set<TicketId> } {
  const planned = new Set<string>();
  const done = new Set<TicketId>();
  let pieces = 0;
  const wanted = tickets.map((id) => state.map.tickets.find((t) => t.id === id)!).sort((a, b) => b.points - a.points);
  const usable = usableRoutes(state, me.id);
  for (const ticket of wanted) {
    const path = shortestPath(state, usable, me.id, planned, ticket.a, ticket.b);
    if (!path) continue;
    const cost = path.reduce((n, r) => n + r.length, 0);
    if (pieces + cost > me.trainPieces) continue;
    pieces += cost;
    done.add(ticket.id);
    for (const r of path) planned.add(r.id);
  }
  return { routes: state.map.routes.filter((r) => planned.has(r.id)), pieces, done };
}

/** The Player's own Routes, and the ones still open to them. */
function usableRoutes(state: GameState, player: PlayerId): Route[] {
  return state.map.routes.filter((r) => {
    const owner = state.claims[r.id];
    if (owner !== undefined) return owner === player;
    // Ask the Rules with an empty payment: only a closed Route fails before the payment check.
    const result = apply(state, player, { type: 'claimRoute', routeId: r.id, cards: {} });
    return result.ok || !CLOSED.includes(result.error.code);
  });
}

/** The Routes still to claim on the cheapest path, or null when there is none. Own and planned Routes cost nothing. */
function shortestPath(state: GameState, usable: Route[], player: PlayerId, planned: Set<string>, from: string, to: string): Route[] | null {
  const free = (r: Route) => state.claims[r.id] === player || planned.has(r.id);
  const dist = new Map<string, number>([[from, 0]]);
  const via = new Map<string, { city: string; route: Route }>();
  const open = new Set([from]);
  while (open.size > 0) {
    const city = [...open].reduce((a, b) => (dist.get(a)! <= dist.get(b)! ? a : b));
    open.delete(city);
    if (city === to) break;
    for (const r of usable) {
      const other = r.a === city ? r.b : r.b === city ? r.a : null;
      if (other === null) continue;
      const cost = dist.get(city)! + (free(r) ? 0 : r.length);
      if (cost < (dist.get(other) ?? Infinity)) {
        dist.set(other, cost);
        via.set(other, { city, route: r });
        open.add(other);
      }
    }
  }
  if (!via.has(to)) return null;
  const path: Route[] = [];
  for (let at = to; at !== from; at = via.get(at)!.city) {
    const { route } = via.get(at)!;
    if (!free(route)) path.push(route);
  }
  return path;
}
