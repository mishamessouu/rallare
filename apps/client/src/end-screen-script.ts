// The ending ceremony as data: what is revealed, in which order, for how
// long, and the scores after each step. Pure, so it can be tested.
import type { FinalScore, GameMap, PlayerId, Route, RouteId, TicketId } from '@rallare/engine';

export type EndingStep = { ms: number; scores: Record<PlayerId, number> } & (
  | { kind: 'intro' }
  | { kind: 'routes' }
  | { kind: 'ticket'; player: PlayerId; ticket: TicketId; done: boolean; points: number }
  | { kind: 'line'; players: PlayerId[]; length: number; bonus: number }
  | { kind: 'winner'; players: PlayerId[] }
);

/** All tickets together take at most this long. */
const TICKETS_MS = 10_000;

export function scriptOf(final: FinalScore[], map: GameMap): EndingStep[] {
  let scores: Record<PlayerId, number> = Object.fromEntries(final.map((x) => [x.player, 0]));
  const steps: EndingStep[] = [{ kind: 'intro', ms: 1300, scores }];
  scores = Object.fromEntries(final.map((x) => [x.player, x.routePoints]));
  steps.push({ kind: 'routes', ms: 3200, scores });

  // The Player with the fewest Route points goes first, and each Player's biggest ticket comes last.
  const tickets = final.slice().sort((a, b) => a.routePoints - b.routePoints).flatMap((x) =>
    [...x.ticketsCompleted.map((id) => ({ id, done: true })), ...x.ticketsFailed.map((id) => ({ id, done: false }))]
      .map(({ id, done }) => ({ player: x.player, ticket: id, done, points: map.tickets.find((k) => k.id === id)?.points ?? 0 }))
      .sort((a, b) => a.points - b.points));
  const ms = Math.min(1700, TICKETS_MS / Math.max(1, tickets.length));
  for (const x of tickets) {
    scores = { ...scores, [x.player]: scores[x.player]! + (x.done ? x.points : -x.points) };
    steps.push({ kind: 'ticket', ms, scores, ...x });
  }

  const holders = final.filter((x) => x.longestLineBonus > 0);
  if (holders.length > 0) {
    scores = { ...scores };
    for (const x of holders) scores[x.player]! += x.longestLineBonus;
    steps.push({ kind: 'line', ms: 2700, scores, players: holders.map((x) => x.player), length: holders[0]!.longestLine, bonus: holders[0]!.longestLineBonus });
  }
  steps.push({ kind: 'winner', ms: 3600, scores, players: final.filter((x) => x.rank === 1).map((x) => x.player) });
  return steps;
}

/** One longest path through these Routes, each used at most once (docs/rules.md, Longest line). */
export function longestPath(routes: Route[]): RouteId[] {
  const used = new Set<RouteId>();
  let best: RouteId[] = [];
  let bestLength = 0;
  const walk = (city: string, length: number): void => {
    if (length > bestLength) { bestLength = length; best = [...used]; }
    for (const r of routes) {
      if (used.has(r.id) || (r.a !== city && r.b !== city)) continue;
      used.add(r.id);
      walk(r.a === city ? r.b : r.a, length + r.length);
      used.delete(r.id);
    }
  };
  for (const city of new Set(routes.flatMap((r) => [r.a, r.b]))) walk(city, 0);
  return best;
}
