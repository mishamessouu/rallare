// Final scoring: the work behind `score` in game.ts. Implementation, not interface.
// Pure graph code over each Player's own Claimed routes.
import type { CityId, FinalScore, GameState, PlayerId, Route, TicketId } from './types.js';

/** A score before ranking. `holdsLongestLine` decides the tie-break even when the bonus is 0. */
type Unranked = Omit<FinalScore, 'rank'> & { holdsLongestLine: boolean };

/** One score per Player, in seat order, with the rank from docs/rules.md. */
export function finalScores(state: GameState): FinalScore[] {
  const lines = state.players.map(p => longestLine(ownRoutes(state, p.id)));
  const best = Math.max(0, ...lines);
  const unranked: Unranked[] = state.players.map((p, i) => {
    const routes = ownRoutes(state, p.id);
    const ticketsCompleted: string[] = [];
    const ticketsFailed: string[] = [];
    let ticketPoints = 0;
    for (const id of p.tickets) {
      const ticket = state.map.tickets.find(t => t.id === id);
      if (!ticket) continue;
      if (connected(routes, ticket.a, ticket.b)) {
        ticketsCompleted.push(id);
        ticketPoints += ticket.points;
      } else {
        ticketsFailed.push(id);
        ticketPoints -= ticket.points;
      }
    }
    const longest = lines[i] as number;
    // With no Routes anywhere there is no line to reward.
    const holdsLongestLine = best > 0 && longest === best;
    const longestLineBonus = holdsLongestLine ? state.rules.longestLineBonus : 0;
    return {
      holdsLongestLine,
      player: p.id,
      routePoints: p.routeScore,
      ticketsCompleted,
      ticketsFailed,
      ticketPoints,
      longestLine: longest,
      longestLineBonus,
      total: p.routeScore + ticketPoints + longestLineBonus,
    };
  });
  // Rank 1 wins. Players equal on every tie-break share a rank.
  return unranked.map(({ holdsLongestLine: _, ...s }, i) => ({
    ...s,
    rank: 1 + unranked.filter(o => beats(o, unranked[i]!)).length,
  }));
}

/** Highest total, then most completed tickets, then the Longest line holder. */
function beats(a: Unranked, b: Unranked): boolean {
  if (a.total !== b.total) return a.total > b.total;
  if (a.ticketsCompleted.length !== b.ticketsCompleted.length) return a.ticketsCompleted.length > b.ticketsCompleted.length;
  return a.holdsLongestLine && !b.holdsLongestLine;
}

/** The Longest line of one Player so far, in Route length. */
export function longestLineOf(state: GameState, player: PlayerId): number {
  return longestLine(ownRoutes(state, player));
}

/** The kept Destination tickets of one Player that their own Routes connect now. */
export function completedTickets(state: GameState, player: PlayerId): TicketId[] {
  const routes = ownRoutes(state, player);
  const kept = state.players.find(p => p.id === player)?.tickets ?? [];
  return kept.filter(id => {
    const ticket = state.map.tickets.find(t => t.id === id);
    return ticket !== undefined && connected(routes, ticket.a, ticket.b);
  });
}

function ownRoutes(state: GameState, player: PlayerId): Route[] {
  return state.map.routes.filter(r => state.claims[r.id] === player);
}

function connected(routes: Route[], from: CityId, to: CityId): boolean {
  const seen = new Set([from]);
  const queue = [from];
  for (let city = queue.shift(); city !== undefined; city = queue.shift()) {
    if (city === to) return true;
    for (const r of routes) {
      const other = r.a === city ? r.b : r.b === city ? r.a : null;
      if (other !== null && !seen.has(other)) {
        seen.add(other);
        queue.push(other);
      }
    }
  }
  return false;
}

/**
 * The longest path through these Routes, counted in Route length. Each Route
 * is used at most once; Cities may repeat. A depth-first search over every
 * start City: exponential in the worst case, but one Player's Routes are few
 * (45 Train pieces make at most about 20 Routes on a real Map).
 */
function longestLine(routes: Route[]): number {
  const used = new Set<string>();
  const walk = (city: CityId): number => {
    let best = 0;
    for (const r of routes) {
      if (used.has(r.id)) continue;
      const other = r.a === city ? r.b : r.b === city ? r.a : null;
      if (other === null) continue;
      used.add(r.id);
      best = Math.max(best, r.length + walk(other));
      used.delete(r.id);
    }
    return best;
  };
  const cities = new Set(routes.flatMap(r => [r.a, r.b]));
  return Math.max(0, ...[...cities].map(walk));
}
