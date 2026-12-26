import { describe, expect, it } from 'vitest';
import { apply } from '../src/index.js';
import type { Action, ApplyResult, GameState } from '../src/index.js';
import { DEFAULT_RULES, RULES_VERSION } from '../src/rules.js';
import { testState } from './fixtures.js';

// A minimal Game state for the checks `apply` makes before any Action rule.
// Issue tests use the richer fixtures in fixtures.ts.
function state(overrides: Partial<GameState> = {}): GameState {
  const hand = { red: 0, orange: 0, yellow: 0, green: 0, blue: 0, purple: 0, black: 0, white: 0, wild: 0 };
  const player = (id: string) => ({ id, name: id, color: '#888', trainPieces: 45, hand: { ...hand },
    tickets: [], pendingTickets: [], routeScore: 0 });
  return {
    rulesVersion: RULES_VERSION,
    map: { id: 'm', name: 'm', cities: [], routes: [], tickets: [] }, rules: DEFAULT_RULES, rng: 1,
    phase: 'playing', players: [player('p1'), player('p2')], current: 0, deck: [], discard: [], market: [],
    ticketPile: [], claims: {}, drawsThisTurn: 0, finalTurnsLeft: null, ...overrides,
  };
}

// Tests check the error code, which the Board translates, not the English message.
const errorCode = (result: ApplyResult) => (result.ok ? null : result.error.code);

describe('apply', () => {
  it('rejects a Player who is not in the Game', () => {
    expect(errorCode(apply(state(), 'p9', { type: 'drawDeck' }))).toBe('unknownPlayer');
  });

  it('rejects every Action after the Game has ended', () => {
    expect(errorCode(apply(state({ phase: 'ended' }), 'p1', { type: 'drawDeck' }))).toBe('gameEnded');
  });

  it("rejects an Action out of Turn", () => {
    const result = apply(state(), 'p2', { type: 'drawDeck' });
    expect(result).toEqual({ ok: false, error: { code: 'notYourTurn', message: "not your Turn: it is p1's Turn" } });
  });

  it('lets any Player keep starting Destination tickets while Players choose them', () => {
    const result = apply(state({ phase: 'choosingTickets' }), 'p2', { type: 'keepTickets', ticketIds: [] });
    expect(errorCode(result)).not.toBe('notYourTurn');
  });

  it('allows only keeping starting Destination tickets while Players choose them', () => {
    const choosing = state({ phase: 'choosingTickets' });
    const actions = [
      { type: 'drawDeck' },
      { type: 'drawMarket', index: 0 },
      { type: 'drawTickets' },
      { type: 'claimRoute', routeId: 'r1', cards: {} },
    ] as const;
    for (const player of ['p1', 'p2']) {
      for (const action of actions) {
        expect(errorCode(apply(choosing, player, action))).toBe('wrongPhase');
      }
    }
  });

  it.each([
    'null', '7', '"drawDeck"', '[]', '{}', '{"type":"stealCards"}', '{"type":"toString"}',
    '{"type":"keepTickets"}', '{"type":"keepTickets","ticketIds":"t1"}', '{"type":"keepTickets","ticketIds":[null]}',
    '{"type":"drawMarket"}', '{"type":"drawMarket","index":"0"}', '{"type":"claimRoute","routeId":{},"cards":{}}',
  ])('refuses the malformed Action %s without a crash', json => {
    for (const phase of ['choosingTickets', 'playing', 'finalRound'] as const) {
      expect(errorCode(apply(state({ phase }), 'p1', JSON.parse(json) as Action))).toBe('invalidAction');
    }
  });

  it.each(['{"type":"claimRoute","routeId":"AB"}', '{"type":"claimRoute","routeId":"AB","cards":null}',
    '{"type":"claimRoute","routeId":"AB","cards":[3]}', '{"type":"claimRoute","routeId":"AB","cards":{"__proto__":3}}',
    '{"type":"claimRoute","routeId":"AB","cards":{"red":"3"}}'])('refuses the malformed payment in %s', json => {
    expect(errorCode(apply(testState(), 'p1', JSON.parse(json) as Action))).toBe('invalidCards');
  });

  it('does not mutate the Game state it is given', () => {
    const s = state();
    const before = JSON.stringify(s);
    apply(s, 'p1', { type: 'drawDeck' });
    expect(JSON.stringify(s)).toBe(before);
  });
});
