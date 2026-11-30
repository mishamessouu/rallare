import { describe, expect, it } from 'vitest';
import { RULES_VERSION } from '@rallare/engine';
import { STUB_RULES_VERSION, stubMap, stubRules } from '../src/stub-rules.js';

const seats = [
  { id: 's0', name: 'Ada', color: 'red' },
  { id: 's1', name: 'Bo', color: 'blue' },
];

describe('stub Rules', () => {
  it.each([-7, 2.5, 2 ** 40, Number.NaN])('deals a full Deck of real Train cards for any Seed (%s)', (seed) => {
    const game = stubRules.setup({ seed, map: stubMap, seats });
    expect(game.deck).toHaveLength(12);
    expect(game.deck.every((card) => typeof card === 'string')).toBe(true);
  });

  it("stamps its own rules version, never the engine's, so a Game record says it was made by the stub", () => {
    expect(stubRules.setup({ seed: 1, map: stubMap, seats }).rulesVersion).toBe(STUB_RULES_VERSION);
    expect(STUB_RULES_VERSION).not.toBe(RULES_VERSION);
  });

  it('emits a Deck draw as hidden, as the engine does, and puts the Train card in the hand', () => {
    const game = stubRules.setup({ seed: 1, map: stubMap, seats });
    const result = stubRules.apply(game, 's0', { type: 'drawDeck' });
    if (!result.ok) throw new Error(result.error.message);
    expect(result.events).toEqual([{ type: 'cardDrawn', player: 's0', card: 'hidden', from: 'deck' }]);
    expect(stubRules.view(result.state, 's0').me.hand[game.deck[0]!]).toBe(1);
  });

  it('ranks Players by hand size without changing Player order', () => {
    const game = stubRules.setup({ seed: 1, map: stubMap, seats: [...seats, { id: 's2', name: 'Cy', color: 'green' }] });
    const players = game.players.map((player, index) => ({ ...player, hand: { ...player.hand, red: index === 0 ? 1 : 2 } }));
    expect(stubRules.score({ ...game, players })).toMatchObject([
      { player: 's0', total: 1, rank: 3 },
      { player: 's1', total: 2, rank: 1 },
      { player: 's2', total: 2, rank: 1 },
    ]);
  });
});
