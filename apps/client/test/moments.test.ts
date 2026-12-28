// The moments of a Game: what changed between two table states, and the story the ending tells.
import { describe, expect, it } from 'vitest';
import { US_MAP } from '@rallare/maps';
import type { FinalScore } from '@rallare/engine';
import { Host } from '../src/local/host.js';
import { fastForward, LOCAL_SEATS, nextAuto, seatState } from '../src/local/local-room.js';
import { longestPath, scriptOf } from '../src/end-screen-script.js';
import { momentsBetween, type Moment } from '../src/moments-diff.js';
import type { SeatState } from '../src/table-state.js';

const start = (() => {
  const host = new Host(US_MAP, LOCAL_SEATS.slice(0, 3), 7);
  fastForward(host, 1);
  const s = seatState(host, 's0');
  return { ...s, legal: null, lines: { s0: 0, s1: 0, s2: 0 }, view: { ...s.view, claims: {}, me: { ...s.view.me, tickets: [] } } } satisfies SeatState;
})();
const legal = { drawTickets: true, deck: true, market: [], payments: {}, why: {} };
/** The state after somebody claimed these Routes. */
const claims = (s: SeatState, owner: string, ...ids: string[]): SeatState => ({ ...s, view: { ...s.view, claims: { ...s.view.claims, ...Object.fromEntries(ids.map((id) => [id, owner])) } } });
const kinds = (moments: Moment[]) => moments.map((m) => m.kind);
const diff = (a: SeatState, b: SeatState) => momentsBetween(a, b, US_MAP);
const long = US_MAP.routes.find((r) => r.length === 6)!;

describe('momentsBetween', () => {
  it('says nothing when nothing happened', () => {
    expect(diff(start, { ...start })).toEqual([]);
  });

  it('gives the points of a Claim to the Player who claimed', () => {
    expect(diff(start, claims(start, 's1', long.id))).toEqual([{ kind: 'claim', player: 's1', route: long.id, length: 6, points: 15 }]);
  });

  it('starts your Turn once, not again after the first of two cards', () => {
    const mine = { ...start, legal };
    expect(kinds(diff(start, mine))).toEqual(['turn']);
    expect(diff(mine, { ...mine, secondDraw: true })).toEqual([]);
  });

  it('finishes a Destination ticket with the way in travel order', () => {
    const a = US_MAP.routes[0]!;
    const b = US_MAP.routes.find((r) => r.id !== a.id && r.id !== a.parallel && (r.a === a.b || r.b === a.b))!;
    const end = b.a === a.b ? b.b : b.a;
    const map = { ...US_MAP, tickets: [{ id: 'x', a: a.a, b: end, points: 9 }] };
    const old = claims(start, 's0', b.id);
    const now = { ...claims(old, 's0', a.id), completed: ['x'] };
    expect(momentsBetween(old, now, map)).toContainEqual({ kind: 'ticket', ticket: 'x', points: 9, routes: [a.id, b.id] });
  });

  it('announces the Final round once, with the Player who started it', () => {
    const old = { ...start, view: { ...start.view, phase: 'playing' as const } };
    const opponents = old.view.opponents.map((p, i) => (i === 1 ? { ...p, trainPieces: 2 } : p));
    const now = { ...old, view: { ...old.view, opponents, phase: 'finalRound' as const, finalTurnsLeft: 3 } };
    expect(diff(old, now)).toEqual([{ kind: 'final', by: opponents[1]!.id, pieces: 2, turnsLeft: 3 }]);
    expect(diff(now, { ...now, view: { ...now.view, finalTurnsLeft: 2 } })).toEqual([]);
  });

  it('tells who takes over the Longest line, but not a tie or a longer lead', () => {
    const lines = (s0: number, s1: number) => ({ ...start, lines: { s0, s1, s2: 0 } });
    expect(diff(lines(9, 5), lines(9, 11))).toEqual([{ kind: 'line', player: 's1', length: 11 }]);
    expect(diff(lines(9, 5), lines(9, 9))).toEqual([]);
    expect(diff(lines(9, 5), lines(12, 5))).toEqual([]);
  });

  it('warns when a Route on the way of an open Destination ticket is taken', () => {
    const map = { ...US_MAP, routes: [long], tickets: [{ id: 'x', a: long.a, b: long.b, points: 9 }] };
    const old = { ...start, view: { ...start.view, me: { ...start.view.me, tickets: ['x'] } } };
    expect(momentsBetween(old, claims(old, 's1', long.id), map)).toContainEqual({ kind: 'lost', player: 's1', route: long.id, ticket: 'x', extra: null });
  });

  it('leaves the end to the ending ceremony, and does not replay a table it missed', () => {
    const ended = claims({ ...start, completed: [US_MAP.tickets[0]!.id], view: { ...start.view, phase: 'ended' } }, 's0', long.id);
    expect(diff(start, ended)).toEqual([]);
    expect(diff(start, claims(start, 's1', ...US_MAP.routes.slice(0, 8).map((r) => r.id)))).toEqual([]);
  });

  it('tells a whole Game with one claim for each Claimed route', () => {
    const host = new Host(US_MAP, LOCAL_SEATS.slice(0, 3), 7);
    let old = seatState(host, 's0');
    const all: Moment[] = [];
    for (let next = nextAuto(host, null); next && host.act(next.player, next.action).ok; next = nextAuto(host, null)) {
      const s = seatState(host, 's0');
      all.push(...diff(old, s));
      old = s;
    }
    expect(old.view.phase).toBe('ended');
    // The last Turn belongs to the ending ceremony.
    expect(all.filter((m) => m.kind === 'claim').length).toBeGreaterThanOrEqual(Object.keys(old.view.claims).length - 1);
    expect(all.filter((m) => m.kind === 'final')).toHaveLength(1);
  });
});

describe('the ending', () => {
  const score = (player: string, routePoints: number, done: string[], failed: string[], bonus: number, rank: number): FinalScore => {
    const points = (ids: string[]) => ids.reduce((sum, id) => sum + US_MAP.tickets.find((x) => x.id === id)!.points, 0);
    const ticketPoints = points(done) - points(failed);
    return { player, routePoints, ticketsCompleted: done, ticketsFailed: failed, ticketPoints, longestLine: 9, longestLineBonus: bonus, total: routePoints + ticketPoints + bonus, rank };
  };
  const [a, b, c] = US_MAP.tickets.map((x) => x.id) as [string, string, string];
  const final = [score('s0', 40, [a], [b], 10, 1), score('s1', 30, [c], [], 0, 2)];

  it('reveals every ticket once and ends on the Final scores', () => {
    const steps = scriptOf(final, US_MAP);
    expect(steps.map((x) => x.kind)).toEqual(['intro', 'routes', 'ticket', 'ticket', 'ticket', 'line', 'winner']);
    expect(steps.at(-1)!.scores).toEqual({ s0: final[0]!.total, s1: final[1]!.total });
  });

  it('stays between 10 and 20 seconds, also with many tickets', () => {
    const ids = US_MAP.tickets.map((x) => x.id);
    for (const scores of [final, [0, 1, 2, 3].map((i) => score(`s${i}`, 50, ids.slice(i * 5, i * 5 + 3), ids.slice(i * 5 + 3, i * 5 + 5), 0, i + 1))]) {
      const total = scriptOf(scores, US_MAP).reduce((sum, x) => sum + x.ms, 0);
      expect(total).toBeGreaterThan(10_000);
      expect(total).toBeLessThan(20_500);
    }
  });

  it('finds the Longest line itself, as long as the Rules say it is', () => {
    const host = new Host(US_MAP, LOCAL_SEATS.slice(0, 3), 7);
    fastForward(host, 999);
    const s = seatState(host, 's0');
    for (const { id } of s.seats) {
      const path = longestPath(US_MAP.routes.filter((r) => s.view.claims[r.id] === id));
      expect(new Set(path).size).toBe(path.length);
      expect(path.reduce((sum, r) => sum + US_MAP.routes.find((x) => x.id === r)!.length, 0)).toBe(s.lines[id]);
    }
  });
});
