import { describe, expect, it } from 'vitest';
import { setup } from '../src/index.js';
import { apply, CARD_COLORS, DEFAULT_RULES, RULES_VERSION } from '../src/index.js';
import type { Action, Card, GameConfig, GameMap, GameState, SeatConfig } from '../src/index.js';
// An invented Map. Four Players need 12 starting Destination tickets, so it has 15.
const testMap: GameMap = {
  id: 'setup-test',
  name: 'Setup test map',
  cities: [
    { id: 'A', name: 'Ashford', lon: 0, lat: 0 },
    { id: 'B', name: 'Brookline', lon: 1, lat: 0 },
    { id: 'C', name: 'Carver', lon: 2, lat: 0 },
  ],
  routes: [
    { id: 'AB', a: 'A', b: 'B', length: 3, color: 'red' },
    { id: 'BC', a: 'B', b: 'C', length: 2, color: 'grey' },
  ],
  tickets: Array.from({ length: 15 }, (_, i) => ({ id: `t-${i}`, a: 'A', b: i % 2 ? 'B' : 'C', points: 4 + (i % 5) })),
};

const seats = (n: number): SeatConfig[] =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `Player ${i + 1}`, color: `#00000${i}` }));

const config = (seed: number, players = 4, overrides: Partial<GameConfig> = {}): GameConfig =>
  ({ seed, map: testMap, seats: seats(players), ...overrides });

const SEEDS = Array.from({ length: 300 }, (_, i) => i * 7919 + 1);
const handSize = (hand: Record<Card, number>) => Object.values(hand).reduce((a, b) => a + b, 0);

/** Every Train card in the Game, wherever it is, counted by colour. */
function countCards(state: GameState): Record<Card, number> {
  const counts = Object.fromEntries([...CARD_COLORS, 'wild'].map(c => [c, 0])) as Record<Card, number>;
  for (const card of [...state.deck, ...state.discard, ...state.market]) counts[card]++;
  for (const p of state.players) for (const [card, n] of Object.entries(p.hand)) counts[card as Card] += n;
  return counts;
}

describe('setup', () => {
  it('gives the same Game for the same Seed', () => {
    expect(setup(config(42))).toEqual(setup(config(42)));
  });

  it('gives a different Game for a different Seed', () => {
    const a = setup(config(1));
    const b = setup(config(2));
    expect(a.deck).not.toEqual(b.deck);
    expect(a.players.map(p => p.pendingTickets)).not.toEqual(b.players.map(p => p.pendingTickets));
  });

  it('deals the starting hand to every Player from the Deck', () => {
    for (const players of [2, 3, 4]) {
      const state = setup(config(5, players));
      for (const p of state.players) expect(handSize(p.hand)).toBe(DEFAULT_RULES.startingHand);
    }
  });

  it('accounts for all 110 Train cards after setup', () => {
    for (const seed of SEEDS) {
      const counts = countCards(setup(config(seed, 2 + (seed % 3))));
      for (const color of CARD_COLORS) expect(counts[color]).toBe(12);
      expect(counts.wild).toBe(14);
    }
  });

  it('puts the starting Destination tickets in pendingTickets, each ticket in one place', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      const state = setup(config(seed));
      for (const p of state.players) {
        expect(p.pendingTickets).toHaveLength(DEFAULT_RULES.startingTickets.draw);
        expect(p.tickets).toEqual([]);
      }
      const everywhere = [...state.ticketPile, ...state.players.flatMap(p => p.pendingTickets)];
      expect([...everywhere].sort()).toEqual(testMap.tickets.map(t => t.id).sort());
    }
  });

  it('shuffles the Destination tickets with the Seed', () => {
    const firstDealt = new Set(SEEDS.slice(0, 50).map(seed => setup(config(seed)).players[0]?.pendingTickets.join()));
    expect(firstDealt.size).toBeGreaterThan(1);
  });

  it('turns five Train cards face up to make the Market', () => {
    for (const seed of SEEDS.slice(0, 50)) expect(setup(config(seed)).market).toHaveLength(DEFAULT_RULES.marketSize);
  });

  it('never shows 3 or more Wild cards in the Market after setup, and resets it when it would', () => {
    let resets = 0;
    for (let seed = 0; seed < 2000; seed++) {
      const state = setup(config(seed, 2));
      expect(state.market.filter(c => c === 'wild').length).toBeLessThan(DEFAULT_RULES.marketWildLimit);
      // At setup, only a Market reset puts cards on the discard pile, five at a time.
      expect(state.discard.length % DEFAULT_RULES.marketSize).toBe(0);
      if (state.discard.length > 0) resets++;
    }
    // About 2% of Seeds deal a first Market with 3 or more Wild cards.
    expect(resets).toBeGreaterThan(0);
  });

  it('resets the Market again and again while Wild cards are common', () => {
    const rules = { cardsPerColor: 3, wildCards: 40 };
    for (const seed of SEEDS.slice(0, 50)) {
      const state = setup(config(seed, 2, { rules }));
      expect(state.market).toHaveLength(5);
      expect(state.market.filter(c => c === 'wild').length).toBeLessThan(3);
    }
  });

  it('stops resetting when no Market without 3 Wild cards can exist', () => {
    const state = setup(config(1, 2, { rules: { cardsPerColor: 0, wildCards: 30 } }));
    expect(state.market).toEqual(['wild', 'wild', 'wild', 'wild', 'wild']);
  });

  it('picks the first Player with the Seed', () => {
    const firsts = new Set(SEEDS.slice(0, 100).map(seed => setup(config(seed)).current));
    expect([...firsts].sort()).toEqual([0, 1, 2, 3]);
  });

  it('starts with Players choosing their starting Destination tickets', () => {
    const state = setup(config(3));
    expect(state.phase).toBe('choosingTickets');
    expect(state.claims).toEqual({});
    expect(state.finalTurnsLeft).toBeNull();
  });

  it('makes each Seat a Player, in seat order, with the rules config', () => {
    const state = setup(config(9, 3, { rules: { trainPieces: 30 } }));
    expect(state.players.map(p => [p.id, p.name, p.trainPieces, p.routeScore])).toEqual([
      ['p1', 'Player 1', 30, 0],
      ['p2', 'Player 2', 30, 0],
      ['p3', 'Player 3', 30, 0],
    ]);
    expect(state.rules).toEqual({ ...DEFAULT_RULES, trainPieces: 30 });
  });

  it('starts a real Game from a 128-bit Seed', () => {
    const state = setup(config(1, 4, { seed: '5eed5eed5eed5eed5eed5eed5eed5eed' }));
    expect(state).toEqual(setup(config(1, 4, { seed: '5eed5eed5eed5eed5eed5eed5eed5eed' })));
    expect(state.rng).toHaveLength(4);
    expect(state.deck).not.toEqual(setup(config(1, 4, { seed: '5eed5eed5eed5eed5eed5eed5eed5eee' })).deck);
  });

  it('does not mutate the config it is given', () => {
    const cfg = config(11, 3, { rules: { trainPieces: 30 } });
    const before = JSON.stringify(cfg);
    const state = setup(deepFreeze(cfg));
    expect(JSON.stringify(cfg)).toBe(before);
    // The Game state shares no objects with the config.
    expect(state.map).not.toBe(cfg.map);
    expect(state.map.tickets).not.toBe(cfg.map.tickets);
  });

  it.each([
    ['one Seat', config(1, 1), /2 to 4 Seats/],
    ['five Seats', config(1, 5), /2 to 4 Seats/],
    ['two Seats with the same id', config(1, 2, { seats: [seats(1)[0]!, seats(1)[0]!] }), /p1.*more than once/],
    ['an empty Seat id', config(1, 2, { seats: [{ id: '', name: 'x', color: '#000' }, seats(1)[0]!] }), /empty/],
    ['a Seed that is not an integer', config(1.5), /Seed/],
    ['a short string Seed', config(1, 2, { seed: 'abc123' }), /Seed/],
    ['too few Destination tickets', config(1, 4, { map: { ...testMap, tickets: testMap.tickets.slice(0, 11) } }), /Destination tickets/],
    ['too few Train cards', config(1, 4, { rules: { cardsPerColor: 2, wildCards: 0 } }), /Train cards/],
    ['more starting tickets to keep than to draw', config(1, 2, { rules: { startingTickets: { draw: 1, keepAtLeast: 2 } } }), /startingTickets/],
    ['more drawn tickets to keep than to draw', config(1, 2, { rules: { ticketDraw: { draw: 3, keepAtLeast: 4 } } }), /ticketDraw/],
    ['no starting tickets to draw', config(1, 2, { rules: { startingTickets: { draw: 0, keepAtLeast: 0 } } }), /startingTickets/],
    ['Train pieces that are not a whole number', config(1, 2, { rules: { trainPieces: 1.5 } }), /trainPieces/],
    ['a negative starting hand', config(1, 2, { rules: { startingHand: -1 } }), /startingHand/],
    ['an empty Market', config(1, 2, { rules: { marketSize: 0 } }), /marketSize/],
  ])('refuses a config with %s', (_name, cfg, message) => {
    expect(() => setup(cfg)).toThrow(message);
  });

  it('stamps the rules version, so a Game record replays to the same Game', () => {
    const record = { config: config(77, 3), rulesVersion: RULES_VERSION, actions: [] as { player: string; action: Action }[] };
    const replay = () => {
      let state = setup(record.config);
      for (const { player, action } of record.actions) {
        const result = apply(state, player, action);
        if (!result.ok) throw new Error(`the Game record has an illegal Action: ${result.error.code}`);
        state = result.state;
      }
      return state;
    };
    const first = replay();
    expect(first.rulesVersion).toBe(record.rulesVersion);
    expect(JSON.stringify(replay())).toBe(JSON.stringify(first));
  });
});

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}
