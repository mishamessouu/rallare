import { describe, expect, it } from 'vitest';
import { apply, view } from '../src/index.js';
import type { Action, ApplyResult, Card, GameState, Hand } from '../src/index.js';
import { hand, player, testState } from './fixtures.js';

const errorCode = (result: ApplyResult) => (result.ok ? null : result.error.code);

function ok(state: GameState, who: string, action: Action): ApplyResult & { ok: true } {
  const result = apply(state, who, action);
  if (!result.ok) throw new Error(`expected a legal Action, got ${result.error.code}: ${result.error.message}`);
  return result;
}

const claim = (routeId: string, cards: Partial<Hand>): Action => ({ type: 'claimRoute', routeId, cards });

/** p1 holds plenty of every colour and some Wild cards. Two Players unless more are asked for. */
function rich(players = 2, overrides: Partial<GameState> = {}): GameState {
  const full = hand({ red: 6, orange: 6, yellow: 6, green: 6, blue: 6, purple: 6, black: 6, white: 6, wild: 4 });
  const ids = ['p1', 'p2', 'p3', 'p4'].slice(0, players);
  return testState({ players: ids.map(id => player(id, { hand: { ...full } })), ...overrides });
}

describe('claiming a Route', () => {
  it('pays the cards, places Train pieces, scores the Route, and passes the Turn', () => {
    const start = rich();
    const { state, events } = ok(start, 'p1', claim('AB', { red: 3 }));
    const p1 = state.players[0]!;
    expect(state.claims).toEqual({ AB: 'p1' });
    expect(p1.hand.red).toBe(3);
    expect(p1.trainPieces).toBe(42);
    expect(p1.routeScore).toBe(4);
    expect(state.discard).toEqual(['red', 'red', 'red']);
    expect(state.current).toBe(1);
    expect(events).toContainEqual({ type: 'routeClaimed', player: 'p1', routeId: 'AB', points: 4 });
  });

  it('scores each length from the route points table', () => {
    const cases: [string, Partial<Hand>, number][] = [
      ['BD1', { green: 1 }, 1],
      ['BC', { orange: 2 }, 2],
      ['AB', { red: 3 }, 4],
      ['AD', { blue: 4 }, 7],
      ['DE', { yellow: 5 }, 10],
      ['CD', { black: 6 }, 15],
    ];
    for (const [routeId, cards, points] of cases) {
      expect(ok(rich(), 'p1', claim(routeId, cards)).state.players[0]!.routeScore).toBe(points);
    }
  });

  it('uses the route points from the rules config', () => {
    const start = rich();
    const rules = { ...start.rules, routePoints: { ...start.rules.routePoints, 3: 9 } };
    expect(ok({ ...start, rules }, 'p1', claim('AB', { red: 3 })).state.players[0]!.routeScore).toBe(9);
  });

  it('adds to the route score the Player already has', () => {
    const start = rich(2, { players: [player('p1', { hand: hand({ red: 3 }), routeScore: 11 }), player('p2')] });
    expect(ok(start, 'p1', claim('AB', { red: 3 })).state.players[0]!.routeScore).toBe(15);
  });

  it('lets Wild cards stand in for the colour', () => {
    expect(ok(rich(), 'p1', claim('AB', { red: 1, wild: 2 })).state.claims.AB).toBe('p1');
    expect(ok(rich(), 'p1', claim('AB', { wild: 3 })).state.claims.AB).toBe('p1');
  });

  it('takes any one colour on a Grey route', () => {
    for (const color of ['purple', 'white'] as const) {
      expect(ok(rich(), 'p1', claim('BC', { [color]: 2 })).state.claims.BC).toBe('p1');
    }
    expect(ok(rich(), 'p1', claim('BC', { orange: 1, wild: 1 })).state.claims.BC).toBe('p1');
    expect(ok(rich(), 'p1', claim('BC', { wild: 2 })).state.claims.BC).toBe('p1');
  });

  it('refuses two colours on a Grey route', () => {
    expect(errorCode(apply(rich(), 'p1', claim('BC', { orange: 1, purple: 1 })))).toBe('wrongCardColor');
  });

  it('refuses cards of another colour', () => {
    expect(errorCode(apply(rich(), 'p1', claim('AB', { blue: 3 })))).toBe('wrongCardColor');
    expect(errorCode(apply(rich(), 'p1', claim('AB', { red: 2, blue: 1 })))).toBe('wrongCardColor');
  });

  it('refuses more or fewer cards than the Route length', () => {
    expect(errorCode(apply(rich(), 'p1', claim('AB', { red: 2 })))).toBe('wrongCardCount');
    expect(errorCode(apply(rich(), 'p1', claim('AB', { red: 4 })))).toBe('wrongCardCount');
    expect(errorCode(apply(rich(), 'p1', claim('AB', {})))).toBe('wrongCardCount');
  });

  it('refuses cards the Player does not hold', () => {
    const start = testState({ players: [player('p1', { hand: hand({ red: 2, wild: 0 }) }), player('p2')] });
    expect(errorCode(apply(start, 'p1', claim('AB', { red: 3 })))).toBe('cardsNotInHand');
    expect(errorCode(apply(start, 'p1', claim('AB', { red: 2, wild: 1 })))).toBe('cardsNotInHand');
  });

  it('refuses card counts that are not whole numbers, and unknown cards', () => {
    const bad: Partial<Hand>[] = [
      { red: 4, wild: -1 },
      { red: 1.5, wild: 1.5 },
      { red: Number.NaN },
      { red: 2, gold: 1 } as unknown as Partial<Hand>,
      null as unknown as Partial<Hand>,
      ['red', 'red', 'red'] as unknown as Partial<Hand>,
    ];
    for (const cards of bad) expect(errorCode(apply(rich(), 'p1', claim('AB', cards)))).toBe('invalidCards');
  });

  it('refuses a Route that is not on the Map', () => {
    expect(errorCode(apply(rich(), 'p1', claim('XY', { red: 3 })))).toBe('noSuchRoute');
  });

  it('refuses a Route that is already claimed', () => {
    const state = ok(rich(), 'p1', claim('AB', { red: 3 })).state;
    expect(errorCode(apply(state, 'p2', claim('AB', { red: 3 })))).toBe('routeAlreadyClaimed');
  });

  it('needs at least as many Train pieces as the Route length', () => {
    const short = testState({ players: [player('p1', { hand: hand({ red: 3 }), trainPieces: 2 }), player('p2')] });
    expect(errorCode(apply(short, 'p1', claim('AB', { red: 3 })))).toBe('notEnoughTrainPieces');
    const exact = testState({ players: [player('p1', { hand: hand({ red: 3 }), trainPieces: 3 }), player('p2')] });
    expect(ok(exact, 'p1', claim('AB', { red: 3 })).state.players[0]!.trainPieces).toBe(0);
  });

  it('keeps the Player view in step: claims and route score are public, the hand is not', () => {
    const state = ok(rich(), 'p1', claim('AB', { red: 3 })).state;
    expect(view(state, 'p2').claims).toEqual({ AB: 'p1' });
    expect(view(state, 'p2').opponents[0]).toMatchObject({ routeScore: 4, trainPieces: 42, handSize: 49 });
  });

  it('starts the Final round when the claim leaves 2 or fewer Train pieces', () => {
    const start = testState({ players: [player('p1', { hand: hand({ red: 3 }), trainPieces: 5 }), player('p2')] });
    const { state, events } = ok(start, 'p1', claim('AB', { red: 3 }));
    expect(state.phase).toBe('finalRound');
    expect(events).toContainEqual({ type: 'finalRoundStarted', by: 'p1' });
  });

  it('tops up a short Market from the paid cards', () => {
    const start = rich(2, { deck: [], discard: [], market: ['red', 'blue'] });
    const { state } = ok(start, 'p1', claim('DE', { yellow: 5 }));
    expect(state.market).toHaveLength(5);
    expect([...state.deck, ...state.discard, ...state.market].sort()).toEqual(['blue', 'red', 'yellow', 'yellow', 'yellow', 'yellow', 'yellow']);
  });

  it('resets a Market of 3 Wild cards once the paid cards make a better one possible', () => {
    // Before the claim, no Market with fewer than 3 Wild cards could be dealt.
    const start = rich(2, { deck: [], discard: [], market: ['wild', 'wild', 'wild', 'blue', 'yellow'] });
    const { state, events } = ok(start, 'p1', claim('AB', { red: 3 }));
    expect(state.market.filter(c => c === 'wild').length).toBeLessThan(3);
    expect([...state.deck, ...state.discard, ...state.market].sort()).toEqual(['blue', 'red', 'red', 'red', 'wild', 'wild', 'wild', 'yellow']);
    expect(events.map(e => e.type)).toEqual(['routeClaimed', 'marketReset']);
  });

  it('reports the Market reset of a top-up as one public event, before the Turn passes', () => {
    // The case from the review of this PR, with the random generator state of testState (1).
    const start = rich(2, { players: [player('p1', { hand: hand({ red: 6, wild: 4 }), trainPieces: 5 }), player('p2')],
      deck: [], discard: [], market: ['wild', 'wild', 'blue', 'yellow'] });
    const { state, events } = ok(start, 'p1', claim('AB', { red: 2, wild: 1 }));
    expect(state.market).toEqual(['yellow', 'blue', 'red', 'wild', 'red']);
    // The first new Market also showed 3 Wild cards, so it reset twice. The log needs to hear it once.
    expect(events.map(e => e.type)).toEqual(['routeClaimed', 'marketReset', 'finalRoundStarted']);
  });

  it('does not mutate the Game state it is given', () => {
    const start = rich();
    const before = JSON.stringify(start);
    ok(start, 'p1', claim('AB', { red: 1, wild: 2 }));
    expect(JSON.stringify(start)).toBe(before);
  });
});

describe('Double routes', () => {
  it('never lets one Player claim both Routes of a pair', () => {
    for (const players of [2, 3, 4]) {
      const claimed = ok(rich(players), 'p1', claim('BD1', { green: 1 })).state;
      // Skip ahead to p1's next Turn.
      const state = { ...claimed, current: 0 };
      expect(errorCode(apply(state, 'p1', claim('BD2', { white: 1 })))).toBe('doubleRouteOwned');
    }
  });

  it('lets another Player claim the second Route with 4 Players', () => {
    const state = ok(rich(4), 'p1', claim('BD1', { green: 1 })).state;
    expect(ok(state, 'p2', claim('BD2', { white: 1 })).state.claims).toEqual({ BD1: 'p1', BD2: 'p2' });
  });

  it('closes the second Route once one is claimed with 2 or 3 Players', () => {
    for (const players of [2, 3]) {
      const state = ok(rich(players), 'p1', claim('BD1', { green: 1 })).state;
      expect(errorCode(apply(state, 'p2', claim('BD2', { white: 1 })))).toBe('doubleRouteClosed');
    }
  });
});

describe('Train cards after claims', () => {
  it('never loses or makes a Train card', () => {
    const count = (s: GameState) => {
      const all: Card[] = [...s.deck, ...s.discard, ...s.market];
      return all.length + s.players.reduce((n, p) => n + Object.values(p.hand).reduce((a, b) => a + b, 0), 0);
    };
    let state = rich();
    const before = count(state);
    state = ok(state, 'p1', claim('AB', { red: 1, wild: 2 })).state;
    state = ok(state, 'p2', claim('CD', { black: 6 })).state;
    state = ok(state, 'p1', claim('BC', { purple: 2 })).state;
    expect(count(state)).toBe(before);
    expect(state.discard).toHaveLength(11);
  });
});
