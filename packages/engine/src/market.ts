// Fill the Market from the Deck, with the Wild card reset from docs/rules.md.
// Implementation, not interface: setup and the card draws use it.
import { shuffle } from './random.js';
import type { Card, RngState, RulesConfig } from './types.js';

/** The parts of the Game state that filling the Market reads and changes. */
export interface CardPiles {
  deck: Card[];
  discard: Card[];
  market: Card[];
  rng: RngState;
}

/**
 * Turn cards from the top of the Deck face up until the Market is full.
 * When the Deck runs out, shuffle the discard pile into a new Deck.
 * When the Market shows `marketWildLimit` or more Wild cards, discard all of
 * it and fill it again, unless no such Market can be avoided with the cards
 * left. Returns new piles, and how many times the Market was reset.
 * Never changes the piles it is given.
 */
export function fillMarket(piles: CardPiles, rules: RulesConfig): CardPiles & { resets: number } {
  let deck = piles.deck.slice();
  let discard = piles.discard.slice();
  let market = piles.market.slice();
  let rng = piles.rng;
  let resets = 0;

  for (;;) {
    while (market.length < rules.marketSize) {
      if (deck.length === 0) {
        if (discard.length === 0) break;
        [deck, rng] = shuffle(discard, rng);
        discard = [];
      }
      market.push(deck.shift() as Card);
    }
    if (wilds(market) < rules.marketWildLimit) break;
    if (!canAvoidWildLimit([...deck, ...discard, ...market], rules)) break;
    discard = [...discard, ...market];
    market = [];
    resets++;
  }
  return { deck, discard, market, rng, resets };
}

const wilds = (cards: readonly Card[]) => cards.filter(c => c === 'wild').length;

/** True if some full Market dealt from these cards shows fewer Wild cards than the limit. */
function canAvoidWildLimit(cards: readonly Card[], rules: RulesConfig): boolean {
  const size = Math.min(rules.marketSize, cards.length);
  return cards.length - wilds(cards) >= size - rules.marketWildLimit + 1;
}
