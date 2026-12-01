import { describe, expect, it } from 'vitest';
import { score } from '../src/index.js';
import type { FinalScore, GameMap, GameState, PlayerState } from '../src/index.js';
import { player, testState, tinyMap } from './fixtures.js';

/** An ended Game on the tiny map where each Player holds the given Routes. */
function ended(owned: Record<string, string[]>, players: PlayerState[] = [player('p1'), player('p2')], map: GameMap = tinyMap): GameState {
  const claims: Record<string, string> = {};
  for (const [who, routes] of Object.entries(owned)) for (const r of routes) claims[r] = who;
  return testState({ map, players, claims, phase: 'ended', finalTurnsLeft: 0 });
}

const of = (scores: FinalScore[], id: string) => scores.find(s => s.player === id)!;

describe('Destination tickets in the Final score', () => {
  it('adds the points of a ticket the Player connected', () => {
    const s = of(score(ended({ p1: ['AB', 'BC'] }, [player('p1', { tickets: ['t-AC'] }), player('p2')])), 'p1');
    expect(s.ticketsCompleted).toEqual(['t-AC']);
    expect(s.ticketsFailed).toEqual([]);
    expect(s.ticketPoints).toBe(5);
  });

  it('subtracts the points of a ticket the Player did not connect', () => {
    const s = of(score(ended({ p1: ['AB'] }, [player('p1', { tickets: ['t-AC'] }), player('p2')])), 'p1');
    expect(s.ticketsCompleted).toEqual([]);
    expect(s.ticketsFailed).toEqual(['t-AC']);
    expect(s.ticketPoints).toBe(-5);
  });

  it("counts only the Player's own Routes, never another Player's", () => {
    const players = [player('p1', { tickets: ['t-AC'] }), player('p2')];
    expect(of(score(ended({ p1: ['AB'], p2: ['BC'] }, players)), 'p1').ticketPoints).toBe(-5);
  });

  it('connects through a longer path of the Player\'s own Routes', () => {
    // A-D-C instead of A-B-C.
    const players = [player('p1', { tickets: ['t-AC', 't-AE'] }), player('p2')];
    const s = of(score(ended({ p1: ['AD', 'CD', 'DE'] }, players)), 'p1');
    expect(s.ticketsCompleted).toEqual(['t-AC', 't-AE']);
    expect(s.ticketPoints).toBe(14);
  });

  it('adds and subtracts tickets together', () => {
    const players = [player('p1', { tickets: ['t-AB', 't-BE', 't-BD'] }), player('p2')];
    const s = of(score(ended({ p1: ['AB', 'BD1'] }, players)), 'p1');
    expect(s.ticketsCompleted).toEqual(['t-AB', 't-BD']);
    expect(s.ticketsFailed).toEqual(['t-BE']);
    expect(s.ticketPoints).toBe(3 + 2 - 6);
  });
});

describe('Longest line', () => {
  it('counts a branch as its longest arm through the middle', () => {
    // A-3-B-2-C and B-1-D: the line A-B-C is 5.
    expect(of(score(ended({ p1: ['AB', 'BC', 'BD1'] })), 'p1').longestLine).toBe(5);
  });

  it('goes around a ring and out again, passing a City twice', () => {
    // Ring A-B-D-A (3 + 1 + 4) and the arm B-C (2): C-B-A-D-B is 10.
    expect(of(score(ended({ p1: ['AB', 'BD1', 'AD', 'BC'] })), 'p1').longestLine).toBe(10);
  });

  it('uses each Route once on a ring', () => {
    expect(of(score(ended({ p1: ['AB', 'BD1', 'AD'] })), 'p1').longestLine).toBe(8);
  });

  it('runs a figure eight through its middle City twice', () => {
    // Two loops that meet at M: M-N-O-M (1+2+3) and M-P-Q-M (4+5+6).
    const eight: GameMap = {
      id: 'eight', name: 'Figure eight',
      cities: ['M', 'N', 'O', 'P', 'Q'].map((id, i) => ({ id, name: id, lon: i, lat: 0 })),
      routes: [
        { id: 'MN', a: 'M', b: 'N', length: 1, color: 'red' },
        { id: 'NO', a: 'N', b: 'O', length: 2, color: 'red' },
        { id: 'OM', a: 'O', b: 'M', length: 3, color: 'red' },
        { id: 'MP', a: 'M', b: 'P', length: 4, color: 'red' },
        { id: 'PQ', a: 'P', b: 'Q', length: 5, color: 'red' },
        { id: 'QM', a: 'Q', b: 'M', length: 6, color: 'red' },
      ],
      tickets: [],
    };
    const s = of(score(ended({ p1: ['MN', 'NO', 'OM', 'MP', 'PQ', 'QM'] }, undefined, eight)), 'p1');
    expect(s.longestLine).toBe(21);
  });

  it('does not join two Routes that only touch through another Player', () => {
    // p1 holds A-B and C-D; p2 holds B-C between them.
    expect(of(score(ended({ p1: ['AB', 'CD'], p2: ['BC'] })), 'p1').longestLine).toBe(6);
  });

  it('gives the bonus to the Player with the longest line', () => {
    // p1: A-B is 3. p2: D-E is 5.
    const scores = score(ended({ p1: ['AB'], p2: ['DE'] }));
    expect(of(scores, 'p1').longestLineBonus).toBe(0);
    expect(of(scores, 'p2').longestLineBonus).toBe(10);
  });

  it('gives the bonus to every tied Player', () => {
    // p1: A-B-C is 5. p2: D-E is 5.
    const scores = score(ended({ p1: ['AB', 'BC'], p2: ['DE'] }, [player('p1'), player('p2'), player('p3')]));
    expect(scores.map(s => s.longestLineBonus)).toEqual([10, 10, 0]);
  });

  it('uses the bonus from the rules config', () => {
    const state = ended({ p1: ['AB'] });
    const scores = score({ ...state, rules: { ...state.rules, longestLineBonus: 4 } });
    expect(of(scores, 'p1').longestLineBonus).toBe(4);
  });

  it('gives a Player with no Routes a line of 0 and no bonus', () => {
    const scores = score(ended({ p1: ['BD1'] }));
    expect(of(scores, 'p2').longestLine).toBe(0);
    expect(of(scores, 'p2').longestLineBonus).toBe(0);
    expect(of(scores, 'p1').longestLineBonus).toBe(10);
  });

  it('gives no bonus when nobody holds a Route', () => {
    expect(score(ended({})).map(s => s.longestLineBonus)).toEqual([0, 0]);
  });
});

describe('Final score totals and the winner', () => {
  it('adds route points, ticket points, and the bonus', () => {
    const players = [player('p1', { routeScore: 6, tickets: ['t-AC', 't-BE'] }), player('p2', { routeScore: 4 })];
    const s = of(score(ended({ p1: ['AB', 'BC'], p2: ['DE'] }, players)), 'p1');
    expect(s).toEqual({
      player: 'p1', routePoints: 6, ticketsCompleted: ['t-AC'], ticketsFailed: ['t-BE'],
      ticketPoints: -1, longestLine: 5, longestLineBonus: 10, total: 15, rank: 1,
    });
  });

  it('returns one score per Player, in seat order', () => {
    const scores = score(ended({}, [player('p3'), player('p1'), player('p2')]));
    expect(scores.map(s => s.player)).toEqual(['p3', 'p1', 'p2']);
  });

  it('ranks the highest total first', () => {
    const players = [player('p1', { routeScore: 4 }), player('p2', { routeScore: 9 }), player('p3', { routeScore: 1 })];
    expect(score(ended({}, players)).map(s => s.rank)).toEqual([2, 1, 3]);
  });

  it('breaks a tie on total with the most completed tickets', () => {
    // p1: 12 route points + 3 (t-AB done) - 2 (t-BD failed) = 13, with 1 ticket done.
    // p2: 13 route points and no tickets = 13, and p2 holds the Longest line (4 against 3).
    // Tickets come before the Longest line, so p1 wins. No bonus, so the totals stay equal.
    const players = [player('p1', { routeScore: 12, tickets: ['t-AB', 't-BD'] }), player('p2', { routeScore: 13 })];
    const state = ended({ p1: ['AB'], p2: ['AD'] }, players);
    const scores = score({ ...state, rules: { ...state.rules, longestLineBonus: 0 } });
    expect(scores.map(s => s.total)).toEqual([13, 13]);
    expect(scores.map(s => s.rank)).toEqual([1, 2]);
  });

  it('breaks a tie on total and tickets with the Longest line holder', () => {
    // Same totals and no tickets. p2 holds the Longest line.
    const players = [player('p1', { routeScore: 20 }), player('p2', { routeScore: 10 })];
    const scores = score(ended({ p1: ['AB'], p2: ['DE'] }, players));
    expect(scores.map(s => s.total)).toEqual([20, 20]);
    expect(scores.map(s => s.rank)).toEqual([2, 1]);
  });

  describe('with a Longest line bonus of 0', () => {
    const zeroBonus = (state: GameState): GameState => ({ ...state, rules: { ...state.rules, longestLineBonus: 0 } });

    it('still breaks a tie on total with the Longest line holder', () => {
      // p1: A-D, a line of 4 and 7 route points. p2: A-B, B-C, B-D, a line of 5 and 7 route points.
      const players = [player('p1', { routeScore: 7 }), player('p2', { routeScore: 7 })];
      const scores = score(zeroBonus(ended({ p1: ['AD'], p2: ['AB', 'BC', 'BD1'] }, players)));
      expect(scores.map(s => s.longestLine)).toEqual([4, 5]);
      expect(scores.map(s => s.total)).toEqual([7, 7]);
      expect(scores.map(s => s.rank)).toEqual([2, 1]);
    });

    it('lets tied Longest line holders share a rank', () => {
      // p1: A-B-C is 5. p2: D-E is 5.
      const players = [player('p1', { routeScore: 6 }), player('p2', { routeScore: 6 })];
      expect(score(zeroBonus(ended({ p1: ['AB', 'BC'], p2: ['DE'] }, players))).map(s => s.rank)).toEqual([1, 1]);
    });

    it('does not break a tie between two Players who do not hold the Longest line', () => {
      // p1: A-B is 3. p2: B-D is 1. p3 holds the Longest line, C-D at 6, with fewer points.
      const players = [player('p1', { routeScore: 5 }), player('p2', { routeScore: 5 }), player('p3', { routeScore: 1 })];
      expect(score(zeroBonus(ended({ p1: ['AB'], p2: ['BD1'], p3: ['CD'] }, players))).map(s => s.rank)).toEqual([1, 1, 3]);
    });
  });

  it('shares the win when every tie-break is equal', () => {
    const players = [player('p1', { routeScore: 7 }), player('p2', { routeScore: 7 }), player('p3', { routeScore: 2 })];
    expect(score(ended({}, players)).map(s => s.rank)).toEqual([1, 1, 3]);
  });

  it('does not mutate the Game state it is given', () => {
    const state = ended({ p1: ['AB', 'BC'] }, [player('p1', { tickets: ['t-AC'] }), player('p2')]);
    const before = JSON.stringify(state);
    score(state);
    expect(JSON.stringify(state)).toBe(before);
  });
});
