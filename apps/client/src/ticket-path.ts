// The Ticket path: the way along the Tracks between the two Cities of a
// Destination ticket, for the Board to light. A display helper from the Map
// and the Player view, like the hints a sharp Player sees at a real table.
// It decides no rule: the server still decides every Claim.
import { FIXED_RULES, type CityId, type GameMap, type PlayerId, type Route, type RouteId, type TicketId } from '@rallare/engine';

export type TicketPath =
  /** The Player's own Routes already connect the two Cities. */
  | { kind: 'connected'; routes: RouteId[]; needed: []; pieces: 0 }
  /** A way exists. `needed` are the Routes on it the Player does not own yet; `pieces` is their total length. */
  | { kind: 'open'; routes: RouteId[]; needed: RouteId[]; pieces: number }
  /** Other Players' Routes cut every way. */
  | { kind: 'blocked' };

/**
 * The cheapest way from `a` to `b`: the fewest Train pieces still to place,
 * then the fewest Routes. The Player's own Routes cost nothing. Routes other
 * Players own are skipped, and so are the `closed` Routes.
 */
export function ticketPath(
  map: GameMap,
  claims: Record<RouteId, PlayerId>,
  me: PlayerId,
  a: CityId,
  b: CityId,
  closed: ReadonlySet<RouteId> = new Set(),
): TicketPath {
  const best = new Map<CityId, { pieces: number; hops: number; via: RouteId | null; from: CityId | null }>([[a, { pieces: 0, hops: 0, via: null, from: null }]]);
  const done = new Set<CityId>();
  for (;;) {
    let city: CityId | null = null;
    for (const [id, cost] of best) {
      if (done.has(id)) continue;
      const c = city === null ? undefined : best.get(city);
      if (!c || cost.pieces < c.pieces || (cost.pieces === c.pieces && cost.hops < c.hops)) city = id;
    }
    if (city === null) return { kind: 'blocked' };
    if (city === b) break;
    done.add(city);
    const here = best.get(city)!;
    for (const route of map.routes) {
      if (route.a !== city && route.b !== city) continue;
      const owner = claims[route.id];
      if (owner !== undefined && owner !== me) continue;
      if (owner === undefined && closed.has(route.id)) continue;
      const next = route.a === city ? route.b : route.a;
      if (done.has(next)) continue;
      const pieces = here.pieces + (owner === me ? 0 : route.length);
      const hops = here.hops + 1;
      const old = best.get(next);
      if (!old || pieces < old.pieces || (pieces === old.pieces && hops < old.hops)) best.set(next, { pieces, hops, via: route.id, from: city });
    }
  }
  const routes: RouteId[] = [];
  for (let at: CityId | null = b; at !== a && at !== null;) {
    const step: { via: RouteId | null; from: CityId | null } = best.get(at)!;
    if (step.via) routes.unshift(step.via);
    at = step.from;
  }
  const needed = routes.filter((r) => claims[r] !== me);
  const pieces = best.get(b)!.pieces;
  return needed.length === 0 ? { kind: 'connected', routes, needed: [], pieces: 0 } : { kind: 'open', routes, needed, pieces };
}

/** Why a free Route is closed for this Player for good: somebody holds its twin on a Double route (docs/rules.md). Null when it is open. */
export function closedWhy(route: Route, claims: Record<RouteId, PlayerId>, me: PlayerId, players: number): 'doubleRouteOwned' | 'doubleRouteClosed' | null {
  const twin = route.parallel ? claims[route.parallel] : undefined;
  if (twin === undefined || claims[route.id] !== undefined) return null;
  if (twin === me) return 'doubleRouteOwned';
  return players < FIXED_RULES.playersForBothDoubleRoutes ? 'doubleRouteClosed' : null;
}

export function closedRoutes(map: GameMap, claims: Record<RouteId, PlayerId>, me: PlayerId, players: number): Set<RouteId> {
  return new Set(map.routes.filter((r) => closedWhy(r, claims, me, players)).map((r) => r.id));
}

/**
 * The Routes that bring this Player's open Destination tickets closer: every
 * Route still needed on their Ticket paths, and its twin on a Double route.
 */
export function wantedRoutes(map: GameMap, claims: Record<RouteId, PlayerId>, me: PlayerId, tickets: readonly TicketId[], closed?: ReadonlySet<RouteId>): Set<RouteId> {
  const pair = (r: { a: CityId; b: CityId }) => [r.a, r.b].sort().join();
  const needed = new Set<RouteId>(map.tickets.filter((tk) => tickets.includes(tk.id)).flatMap((tk) => {
    const path = ticketPath(map, claims, me, tk.a, tk.b, closed);
    return path.kind === 'open' ? path.needed : [];
  }));
  const pairs = new Set(map.routes.filter((r) => needed.has(r.id)).map(pair));
  return new Set(map.routes.filter((r) => !claims[r.id] && pairs.has(pair(r))).map((r) => r.id));
}
