import { describe, expect, it } from 'vitest';
import { apply, CARD_COLORS, view } from '../src/index.js';
import type { Action, ApplyResult, Card, GameState } from '../src/index.js';
import { hand, player, testState } from './fixtures.js';

const errorCode = (result: ApplyResult) => (result.ok ? null : result.error.code);

function ok(state: GameState, who: string, action: Action): ApplyResult & { ok: true } {
  const result = apply(state, who, action);
  if (!result.ok) throw new Error(`expected a legal Action, got ${result.error.code}: ${result.error.message}`);
  return result;
}

const deck: Action = { type: 'drawDeck' };
const market = (index: number): Action => ({ type: 'drawMarket', index });
const cards = (n: number, card: Card): Card[] => Array.from({ length: n }, () => card);

/** Every Train card in the Game, wherever it is, counted by colour. */
function countCards(state: GameState): Record<string, number> {
  const counts: Record<string, number> = {};
  const add = (card: string, n = 1) => { counts[card] = (counts[card] ?? 0) + n; };
  for (const card of [...state.deck, ...state.discard, ...state.market]) add(card);
  for (const p of state.players) for (const [card, n] of Object.entries(p.hand)) if (n > 0) add(card, n);
  return counts;
}

describe('drawing from the Deck', () => {
  it('takes the top card into the hand and keeps the Turn for a second card', () => {
    const start = testState({ deck: ['orange', 'purple', ...cards(10, 'white')] });
    const { state, events } = ok(start, 'p1', deck);
    expect(state.players[0]!.hand).toEqual(hand({ orange: 1 }));
    expect(state.deck[0]).toBe('purple');
    expect(state.current).toBe(0);
    expect(state.drawsThisTurn).toBe(1);
    // Game events are public, so a card from the Deck stays hidden.
    expect(events).toEqual([{ type: 'cardDrawn', player: 'p1', card: 'hidden', from: 'deck' }]);
  });

  it('passes the Turn after the second card', () => {
    const start = testState({ deck: ['orange', 'purple', ...cards(10, 'white')] });
    const { state } = ok(ok(start, 'p1', deck).state, 'p1', deck);
    expect(state.players[0]!.hand).toEqual(hand({ orange: 1, purple: 1 }));
    expect(state.current).toBe(1);
    expect(state.drawsThisTurn).toBe(0);
  });

  it('counts a Wild card from the Deck as a normal draw', () => {
    const start = testState({ deck: ['wild', 'wild', ...cards(10, 'white')] });
    const first = ok(start, 'p1', deck).state;
    expect(first.current).toBe(0);
    const second = ok(first, 'p1', deck).state;
    expect(second.players[0]!.hand.wild).toBe(2);
    expect(second.current).toBe(1);
  });

  it('shuffles the discard pile into a new Deck when the Deck is empty', () => {
    const discard: Card[] = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'];
    const start = testState({ deck: [], discard });
    const { state } = ok(start, 'p1', deck);
    expect(state.discard).toEqual([]);
    expect(state.deck).toHaveLength(5);
    expect([...state.deck, ...CARD_COLORS.filter(c => state.players[0]!.hand[c] === 1)].sort()).toEqual([...discard].sort());
    expect(state.rng).not.toBe(start.rng);
  });

  it('shuffles with the Seed: the same state gives the same Deck, another Seed another one', () => {
    const discard: Card[] = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'black', 'white'];
    const deckFor = (rng: number) => ok(testState({ deck: [], discard, rng }), 'p1', deck).state.deck;
    expect(deckFor(7)).toEqual(deckFor(7));
    const orders = new Set(Array.from({ length: 20 }, (_, rng) => deckFor(rng).join()));
    expect(orders.size).toBeGreaterThan(1);
  });

  it('refuses a Deck draw when the Deck and the discard pile are both empty', () => {
    expect(errorCode(apply(testState({ deck: [], discard: [] }), 'p1', deck))).toBe('deckEmpty');
  });
});

describe('drawing from the Market', () => {
  it('takes the card and refills the Market from the Deck at once', () => {
    const start = testState({ deck: ['orange', 'purple', ...cards(10, 'white')] });
    const { state, events } = ok(start, 'p1', market(1));
    expect(state.players[0]!.hand).toEqual(hand({ blue: 1 }));
    expect([...state.market].sort()).toEqual(['black', 'green', 'orange', 'red', 'yellow']);
    expect(state.deck[0]).toBe('purple');
    expect(state.current).toBe(0);
    expect(events).toEqual([{ type: 'cardDrawn', player: 'p1', card: 'blue', from: 'market' }]);
  });

  it('passes the Turn after a second card from the Market', () => {
    const start = testState({ deck: ['orange', 'purple', ...cards(10, 'white')] });
    const { state } = ok(ok(start, 'p1', market(0)).state, 'p1', market(0));
    expect(state.current).toBe(1);
    expect(state.players[0]!.hand).toEqual(hand({ red: 1, blue: 1 }));
  });

  it('mixes the Market and the Deck in one Turn', () => {
    const start = testState({ deck: ['orange', 'purple', ...cards(10, 'white')] });
    const { state } = ok(ok(start, 'p1', deck).state, 'p1', market(0));
    expect(state.players[0]!.hand).toEqual(hand({ orange: 1, red: 1 }));
    expect(state.current).toBe(1);
  });

  it('makes a Wild card from the Market the whole draw', () => {
    const start = testState({ market: ['wild', 'red', 'blue', 'green', 'yellow'], deck: cards(10, 'white') });
    const { state } = ok(start, 'p1', market(0));
    expect(state.players[0]!.hand.wild).toBe(1);
    expect(state.current).toBe(1);
    expect(state.drawsThisTurn).toBe(0);
  });

  it('refuses a Wild card from the Market as the second card', () => {
    const start = testState({ market: ['wild', 'red', 'blue', 'green', 'yellow'], deck: cards(10, 'white') });
    const first = ok(start, 'p1', deck).state;
    expect(errorCode(apply(first, 'p1', market(0)))).toBe('wildAsSecondCard');
  });

  it('refuses a Market position with no card', () => {
    for (const index of [-1, 5, 1.5, Number.NaN]) {
      expect(errorCode(apply(testState(), 'p1', market(index)))).toBe('noSuchMarketCard');
    }
    expect(errorCode(apply(testState({ market: ['red'] }), 'p1', market(1)))).toBe('noSuchMarketCard');
  });

  it('resets the Market when the refill shows 3 Wild cards', () => {
    const start = testState({
      market: ['wild', 'wild', 'red', 'blue', 'green'],
      deck: ['wild', ...cards(10, 'orange')],
      discard: [],
    });
    const { state, events } = ok(start, 'p1', market(2));
    expect(state.market).toEqual(cards(5, 'orange'));
    expect([...state.discard].sort()).toEqual(['blue', 'green', 'wild', 'wild', 'wild']);
    expect(events).toEqual([
      { type: 'cardDrawn', player: 'p1', card: 'red', from: 'market' },
      { type: 'marketReset' },
    ]);
  });

  it('resets the Market again when the new one also shows 3 Wild cards, and says so once', () => {
    const start = testState({
      market: ['wild', 'wild', 'red', 'blue', 'green'],
      deck: ['wild', 'wild', 'wild', 'wild', 'orange', 'orange', ...cards(10, 'purple')],
      discard: [],
    });
    const { state, events } = ok(start, 'p1', market(2));
    expect(state.market).toEqual(cards(5, 'purple'));
    expect(events.filter(e => e.type === 'marketReset')).toHaveLength(1);
  });

  it('refills the Market from the shuffled discard pile when the Deck is empty', () => {
    const start = testState({ deck: [], discard: ['purple', 'purple'] });
    const { state } = ok(start, 'p1', market(0));
    expect(state.market).toHaveLength(5);
    expect(state.market).toContain('purple');
    expect(state.deck).toEqual(['purple']);
  });

  it('allows Market draws when the Deck and the discard pile are empty', () => {
    const start = testState({ deck: [], discard: [] });
    const { state } = ok(ok(start, 'p1', market(0)).state, 'p1', market(0));
    expect(state.market).toEqual(['green', 'yellow', 'black']);
    expect(state.current).toBe(1);
  });

  it('ends the Turn after one card when no second card can be drawn', () => {
    const start = testState({ deck: [], discard: [], market: ['red', 'wild', 'wild', 'wild', 'wild'] });
    const { state } = ok(start, 'p1', market(0));
    expect(state.current).toBe(1);
    expect(state.drawsThisTurn).toBe(0);
  });
});

describe('a draw in progress', () => {
  it('allows only a second card draw', () => {
    const first = ok(testState(), 'p1', deck).state;
    const others: Action[] = [
      { type: 'drawTickets' },
      { type: 'claimRoute', routeId: 'BD1', cards: { green: 1 } },
      { type: 'keepTickets', ticketIds: [] },
    ];
    for (const action of others) expect(errorCode(apply(first, 'p1', action))).toBe('drawInProgress');
  });

  it('starts the Final round when the Turn ends with 2 or fewer Train pieces', () => {
    const start = testState({ players: [player('p1', { trainPieces: 2 }), player('p2')] });
    const { state, events } = ok(ok(start, 'p1', deck).state, 'p1', deck);
    expect(state.phase).toBe('finalRound');
    expect(events).toContainEqual({ type: 'finalRoundStarted', by: 'p1' });
  });

  it('never loses or makes a Train card, and never mutates its input', () => {
    let state = testState();
    const before = countCards(state);
    for (let i = 0; i < 300; i++) {
      const who = state.players[state.current]!.id;
      const snapshot = JSON.stringify(state);
      // Walk through the draw options in a fixed pattern and take the first legal one.
      const options: Action[] = [deck, ...state.market.map((_, index) => market(index))];
      const shifted = [...options.slice(i % options.length), ...options.slice(0, i % options.length)];
      const result = shifted.map(a => apply(state, who, a)).find(r => r.ok);
      expect(JSON.stringify(state)).toBe(snapshot);
      if (!result?.ok) break;
      state = result.state;
      expect(countCards(state)).toEqual(before);
    }
  });

  it("shows the drawing Player their card, and the others only the hand size", () => {
    const start = testState({ deck: ['orange', ...cards(10, 'white')] });
    const { state } = ok(start, 'p1', deck);
    expect(view(state, 'p1').me.hand.orange).toBe(1);
    expect(view(state, 'p2').opponents[0]!.handSize).toBe(1);
  });
});
