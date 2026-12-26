// What changed between two table states that deserves attention. Pure: it
// reads the two states and the Map, and decides no rule.
import { DEFAULT_RULES, type GameMap, type PlayerId, type Route, type RouteId, type TicketId } from '@rallare/engine';
import type { SeatState } from './table-state.js';
import { ticketPath } from './ticket-path.js';

export type Moment =
  | { kind: 'claim'; player: PlayerId; route: RouteId; length: number; points: number }
  /** You finished a Destination ticket. `routes` is the way between its Cities, in travel order. */
  | { kind: 'ticket'; ticket: TicketId; points: number; routes: RouteId[] }
  /** The Final round starts. `by` is the Player who runs low on Train pieces. */
  | { kind: 'final'; by: PlayerId; pieces: number; turnsLeft: number }
  | { kind: 'line'; player: PlayerId; length: number }
  /** Somebody took a Route you needed. `extra` is what the way round costs in Train pieces, null when no way is left. */
  | { kind: 'lost'; player: PlayerId; route: RouteId; ticket: TicketId; extra: number | null }
  | { kind: 'turn' };

/** A shorter Longest line than this changes hands too often to be news. */
const LINE_NEWS = 7;
/** A way round that costs less than this is no loss. */
const LOST_NEWS = 2;

export function momentsBetween(old: SeatState, s: SeatState, map: GameMap): Moment[] {
  const claimed = Object.keys(s.view.claims).filter((id) => !old.view.claims[id]);
  // Another Game, or a table that was away for a while: nothing to replay.
  if (s.you !== old.you || s.turns < old.turns || claimed.length > s.seats.length) return [];

  const found: Moment[] = [];
  const ended = s.view.phase === 'ended';
  const routes = claimed.flatMap((id) => map.routes.find((r) => r.id === id) ?? []);
  for (const route of routes) {
    found.push({ kind: 'claim', player: s.view.claims[route.id]!, route: route.id, length: route.length, points: DEFAULT_RULES.routePoints[route.length] ?? 0 });
  }
  // The ending ceremony tells the rest.
  if (ended) return found;

  for (const id of s.completed) {
    const ticket = old.completed.includes(id) ? undefined : map.tickets.find((x) => x.id === id);
    if (!ticket) continue;
    const path = ticketPath(map, s.view.claims, s.you, ticket.a, ticket.b);
    found.push({ kind: 'ticket', ticket: id, points: ticket.points, routes: path.kind === 'connected' ? path.routes : [] });
  }

  if (s.view.phase === 'finalRound' && old.view.phase !== 'finalRound') {
    const low = [s.view.me, ...s.view.opponents].reduce((a, b) => (b.trainPieces < a.trainPieces ? b : a));
    found.push({ kind: 'final', by: low.id, pieces: low.trainPieces, turnsLeft: s.view.finalTurnsLeft ?? s.seats.length });
  }

  const leader = soleLeader(s.lines);
  if (leader && leader !== soleLeader(old.lines) && s.lines[leader]! >= LINE_NEWS) {
    found.push({ kind: 'line', player: leader, length: s.lines[leader]! });
  }

  const lost = lostRoute(old, s, routes, map);
  if (lost) found.push(lost);

  if (s.legal !== null && (old.legal === null || s.turns > old.turns)) found.push({ kind: 'turn' });
  return found;
}

function soleLeader(lines: Record<PlayerId, number>): PlayerId | null {
  const best = Math.max(0, ...Object.values(lines));
  const holders = Object.keys(lines).filter((id) => lines[id] === best);
  return best > 0 && holders.length === 1 ? holders[0]! : null;
}

/** The worst hit to one of your open Destination tickets, if there is one. */
function lostRoute(old: SeatState, s: SeatState, claimed: Route[], map: GameMap): Moment | null {
  let worst: Extract<Moment, { kind: 'lost' }> | null = null;
  const wasClosed = closedDoubles(old, map);
  const isClosed = closedDoubles(s, map);
  for (const id of s.view.me.tickets) {
    const ticket = s.completed.includes(id) ? undefined : map.tickets.find((x) => x.id === id);
    if (!ticket) continue;
    const before = ticketPath(map, old.view.claims, s.you, ticket.a, ticket.b, wasClosed);
    if (before.kind !== 'open') continue;
    const route = claimed.find((r) => s.view.claims[r.id] !== s.you && (before.needed.includes(r.id) || before.needed.includes(r.parallel ?? '')));
    if (!route) continue;
    const after = ticketPath(map, s.view.claims, s.you, ticket.a, ticket.b, isClosed);
    const extra = after.kind === 'blocked' ? null : after.pieces - before.pieces;
    if (extra !== null && extra < LOST_NEWS) continue;
    if (!worst || (extra ?? Infinity) > (worst.extra ?? Infinity)) {
      worst = { kind: 'lost', player: s.view.claims[route.id]!, route: route.id, ticket: id, extra };
    }
  }
  return worst;
}

/** With 2 or 3 Players only one Route of a pair is open (docs/rules.md). A hint for the way round; the server decides. */
function closedDoubles(s: SeatState, map: GameMap): Set<RouteId> {
  if (s.seats.length > 3) return new Set();
  return new Set(map.routes.filter((r) => r.parallel && s.view.claims[r.parallel] && !s.view.claims[r.id]).map((r) => r.id));
}
