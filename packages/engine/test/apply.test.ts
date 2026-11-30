import { describe, expect, it } from 'vitest';
import { apply } from '../src/index.js';
import type { GameState } from '../src/index.js';
import { DEFAULT_RULES } from '../src/rules.js';

// A minimal Game state for the checks `apply` makes before any Action rule.
// Issue tests use the richer fixtures in fixtures.ts.
function state(overrides: Partial<GameState> = {}): GameState {
  const hand = { red: 0, orange: 0, yellow: 0, green: 0, blue: 0, purple: 0, black: 0, white: 0, wild: 0 };
  const player = (id: string) => ({ id, name: id, color: '#888', trainPieces: 45, hand: { ...hand },
    tickets: [], pendingTickets: [], routeScore: 0 });
  return {
    map: { id: 'm', name: 'm', cities: [], routes: [], tickets: [] }, rules: DEFAULT_RULES, rng: 1,
    phase: 'playing', players: [player('p1'), player('p2')], current: 0, deck: [], discard: [], market: [],
    ticketPile: [], claims: {}, drawsThisTurn: 0, finalTurnsLeft: null, ...overrides,
  };
}

describe('apply', () => {
  it('rejects a Player who is not in the Game', () => {
    expect(apply(state(), 'p9', { type: 'drawDeck' })).toEqual({ ok: false, error: 'no such Player: p9' });
  });

  it('rejects every Action after the Game has ended', () => {
    expect(apply(state({ phase: 'ended' }), 'p1', { type: 'drawDeck' })).toEqual({ ok: false, error: 'the Game has ended' });
  });

  it("rejects an Action out of Turn", () => {
    const result = apply(state(), 'p2', { type: 'drawDeck' });
    expect(result).toEqual({ ok: false, error: "not your Turn: it is p1's Turn" });
  });

  it('lets any Player keep starting Destination tickets while Players choose them', () => {
    const result = apply(state({ phase: 'choosingTickets' }), 'p2', { type: 'keepTickets', ticketIds: [] });
    expect(result.ok === false && result.error).not.toMatch(/not your Turn/);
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
        expect(apply(choosing, player, action)).toEqual({
          ok: false, error: 'only keepTickets while Players choose their starting Destination tickets',
        });
      }
    }
  });

  it('does not mutate the Game state it is given', () => {
    const s = state();
    const before = JSON.stringify(s);
    apply(s, 'p1', { type: 'drawDeck' });
    expect(JSON.stringify(s)).toBe(before);
  });
});
