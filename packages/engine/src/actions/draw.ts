// Draw Train cards: the Market and the Deck. Issue #3.
import { fillMarket } from '../market.js';
import { FIXED_RULES } from '../rules.js';
import { shuffle } from '../random.js';
import { endTurn } from '../turn.js';
import { fail, type ActionHandler } from './handler.js';
import type { ApplyResult, Card, GameEvent, GameState, PlayerState } from '../types.js';

const DRAWS_PER_TURN = FIXED_RULES.drawsPerTurn;

/**
 * Take the top card of the Deck. An empty Deck first becomes the shuffled
 * discard pile. A Wild card from the Deck is a normal draw.
 */
export const drawDeck: ActionHandler<'drawDeck'> = (state, player) => {
  let deck = state.deck;
  let discard = state.discard;
  let rng = state.rng;
  if (deck.length === 0) {
    if (discard.length === 0) return fail('deckEmpty', 'the Deck and the discard pile are both empty');
    [deck, rng] = shuffle(discard, rng);
    discard = [];
  }
  const card = deck[0] as Card;
  const next: GameState = { ...state, deck: deck.slice(1), discard, rng, players: give(state.players, player, card) };
  // Game events are public: the card from the Deck stays hidden.
  return afterDraw(next, [{ type: 'cardDrawn', player: playerId(state, player), card: 'hidden', from: 'deck' }], false);
};

/**
 * Take one face-up card from the Market, then refill it at once. A Wild card
 * is the whole draw, and never allowed as the second card.
 */
export const drawMarket: ActionHandler<'drawMarket'> = (state, player, action) => {
  const { index } = action;
  if (!Number.isInteger(index) || index < 0 || index >= state.market.length) {
    return fail('noSuchMarketCard', `the Market has no card at position ${index}`);
  }
  const card = state.market[index] as Card;
  if (card === 'wild' && state.drawsThisTurn > 0) {
    return fail('wildAsSecondCard', 'a Wild card from the Market cannot be the second card');
  }
  const piles = fillMarket(
    { deck: state.deck, discard: state.discard, market: state.market.filter((_, i) => i !== index), rng: state.rng },
    state.rules,
  );
  const next: GameState = {
    ...state,
    deck: piles.deck,
    discard: piles.discard,
    market: piles.market,
    rng: piles.rng,
    players: give(state.players, player, card),
  };
  const events: GameEvent[] = [{ type: 'cardDrawn', player: playerId(state, player), card, from: 'market' }];
  for (let i = 0; i < piles.resets; i++) events.push({ type: 'marketReset' });
  return afterDraw(next, events, card === 'wild');
};

/**
 * Count the draw and end the Turn after the last one: after the second
 * card, after a Wild card from the Market, or when no second card can be
 * drawn at all.
 */
function afterDraw(state: GameState, events: GameEvent[], wholeDraw: boolean): ApplyResult {
  const draws = state.drawsThisTurn + 1;
  if (wholeDraw || draws >= DRAWS_PER_TURN || !canDrawSecond(state)) {
    const end = endTurn(state);
    return { ok: true, state: end.state, events: [...events, ...end.events] };
  }
  return { ok: true, state: { ...state, drawsThisTurn: draws }, events };
}

/** A second card needs the Deck, the discard pile, or a Market card that is not Wild. */
function canDrawSecond(state: GameState): boolean {
  return state.deck.length > 0 || state.discard.length > 0 || state.market.some(c => c !== 'wild');
}

function give(players: PlayerState[], index: number, card: Card): PlayerState[] {
  return players.map((p, i) => (i === index ? { ...p, hand: { ...p.hand, [card]: p.hand[card] + 1 } } : p));
}

const playerId = (state: GameState, index: number) => (state.players[index] as PlayerState).id;
