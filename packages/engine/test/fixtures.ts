// Shared test fixtures. Each engine task builds its test states from these,
// so tasks can be written side by side without waiting for setup().
import { CARD_COLORS, type Card, type GameMap, type GameState, type Hand, type PlayerState } from '../src/types.js';
import { DEFAULT_RULES, RULES_VERSION } from '../src/rules.js';
import { seedRng } from '../src/random.js';

/**
 * A tiny invented map. A grey route, a double route, a length-6 route,
 * and a ring (A-B-C-D-A) so longest-line tests can revisit a city.
 *
 *   A --3 red-- B --2 grey-- C
 *    \          ||          /
 *     4 blue   1 green    6 black
 *      \       1 white   /
 *       ------- D -------        D --5 yellow-- E
 */
export const tinyMap: GameMap = {
  id: 'tiny',
  name: 'Tiny test map',
  cities: [
    { id: 'A', name: 'Ashford', lon: 0, lat: 0 },
    { id: 'B', name: 'Brookline', lon: 1, lat: 0 },
    { id: 'C', name: 'Carver', lon: 2, lat: 0 },
    { id: 'D', name: 'Dunmore', lon: 1, lat: -1 },
    { id: 'E', name: 'Elkton', lon: 2, lat: -2 },
  ],
  routes: [
    { id: 'AB', a: 'A', b: 'B', length: 3, color: 'red' },
    { id: 'BC', a: 'B', b: 'C', length: 2, color: 'grey' },
    { id: 'BD1', a: 'B', b: 'D', length: 1, color: 'green', parallel: 'BD2' },
    { id: 'BD2', a: 'B', b: 'D', length: 1, color: 'white', parallel: 'BD1' },
    { id: 'AD', a: 'A', b: 'D', length: 4, color: 'blue' },
    { id: 'CD', a: 'C', b: 'D', length: 6, color: 'black' },
    { id: 'DE', a: 'D', b: 'E', length: 5, color: 'yellow' },
  ],
  tickets: [
    { id: 't-AC', a: 'A', b: 'C', points: 5 },
    { id: 't-AE', a: 'A', b: 'E', points: 9 },
    { id: 't-BE', a: 'B', b: 'E', points: 6 },
    { id: 't-CE', a: 'C', b: 'E', points: 7 },
    { id: 't-AB', a: 'A', b: 'B', points: 3 },
    { id: 't-BD', a: 'B', b: 'D', points: 2 },
  ],
};

export function emptyHand(): Hand {
  const hand = { wild: 0 } as Hand;
  for (const c of CARD_COLORS) hand[c] = 0;
  return hand;
}

export function hand(cards: Partial<Hand>): Hand {
  return { ...emptyHand(), ...cards };
}

export function player(id: string, overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    id,
    name: id,
    color: '#888888',
    trainPieces: DEFAULT_RULES.trainPieces,
    hand: emptyHand(),
    tickets: [],
    pendingTickets: [],
    routeScore: 0,
    ...overrides,
  };
}

/** A full deck in a fixed, unshuffled order. */
export function orderedDeck(): Card[] {
  const deck: Card[] = [];
  for (const c of CARD_COLORS) for (let i = 0; i < DEFAULT_RULES.cardsPerColor; i++) deck.push(c);
  for (let i = 0; i < DEFAULT_RULES.wildCards; i++) deck.push('wild');
  return deck;
}

const TEST_MARKET: Card[] = ['red', 'blue', 'green', 'yellow', 'black'];

/** The full deck less the given cards, so the piles together hold exactly 110 cards. */
function deckWithout(taken: Card[]): Card[] {
  const deck = orderedDeck();
  for (const card of taken) deck.splice(deck.indexOf(card), 1);
  return deck;
}

/** A mid-game state on the tiny map with two players. Override what a test needs. */
export function testState(overrides: Partial<GameState> = {}): GameState {
  return {
    rulesVersion: RULES_VERSION,
    map: tinyMap,
    rules: DEFAULT_RULES,
    rng: seedRng(1),
    phase: 'playing',
    players: [player('p1'), player('p2')],
    current: 0,
    deck: deckWithout(TEST_MARKET),
    discard: [],
    market: [...TEST_MARKET],
    ticketPile: tinyMap.tickets.map(t => t.id),
    claims: {},
    drawsThisTurn: 0,
    finalTurnsLeft: null,
    ...overrides,
  };
}
