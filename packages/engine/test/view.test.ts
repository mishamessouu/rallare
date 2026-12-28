import { describe, expect, it } from 'vitest';
import { apply, score, setup, view } from '../src/index.js';
import type { GameConfig, GameMap, GameState, Seed } from '../src/index.js';
import { player, testState } from './fixtures.js';

// An invented Map with enough Destination tickets for four Players.
const testMap: GameMap = {
  id: 'view-test',
  name: 'View test map',
  cities: [
    { id: 'A', name: 'Ashford', lon: 0, lat: 0 },
    { id: 'B', name: 'Brookline', lon: 1, lat: 0 },
  ],
  routes: [{ id: 'AB', a: 'A', b: 'B', length: 3, color: 'red' }],
  tickets: Array.from({ length: 15 }, (_, i) => ({ id: `ticket-${i}`, a: 'A', b: 'B', points: 4 })),
};

const config = (seed: Seed, players: number): GameConfig => ({
  seed,
  map: testMap,
  seats: Array.from({ length: players }, (_, i) => ({ id: `p${i + 1}`, name: `Player ${i + 1}`, color: '#123456' })),
});

/** Every key path in a JSON value, such as "opponents.0.handSize". */
function keyPaths(value: unknown, prefix = ''): string[] {
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return [path, ...keyPaths(child, path)];
  });
}

/** Every run of `size` cards in a row from the Deck, as it would look in JSON. */
function deckRuns(state: GameState, size: number): string[] {
  const runs: string[] = [];
  for (let i = 0; i + size <= state.deck.length; i++) runs.push(JSON.stringify(state.deck.slice(i, i + size)).slice(1, -1));
  return runs;
}

describe('view', () => {
  it("shows a Player their own hand and Destination tickets", () => {
    const state = setup(config(1, 3));
    const me = state.players[1]!;
    const v = view(state, me.id);
    expect(v.me).toEqual(me);
    expect(v.opponents.map(o => o.id)).toEqual(state.players.filter(p => p.id !== me.id).map(p => p.id));
  });

  it("shows the public facts about each other Player as counts", () => {
    const state = setup(config(2, 4));
    const v = view(state, 'p1');
    for (const o of v.opponents) {
      const p = state.players.find(x => x.id === o.id)!;
      expect(o).toEqual({
        id: p.id, name: p.name, color: p.color, trainPieces: p.trainPieces, routeScore: p.routeScore,
        handSize: 4, ticketCount: 0, pendingTicketCount: 3,
      });
    }
  });

  it('shows the public table: Market, pile sizes, Claimed routes, phase, and whose Turn it is', () => {
    const state = setup(config(3, 2));
    const v = view(state, 'p2');
    expect(v.market).toEqual(state.market);
    expect(v.deckSize).toBe(state.deck.length);
    expect(v.ticketPileSize).toBe(state.ticketPile.length);
    expect(v.claims).toEqual({});
    expect(v.phase).toBe('choosingTickets');
    expect(v.currentPlayer).toBe(state.players[state.current]!.id);
    expect(v.finalTurnsLeft).toBeNull();
  });

  it('shows the Longest line of every Player, as the Final score counts it', () => {
    const state = testState({ claims: { AB: 'p1', BC: 'p1', DE: 'p2' } });
    for (const id of ['p1', 'p2']) expect(view(state, id).longestLines).toEqual({ p1: 5, p2: 5 });
    expect(score(state).map(s => s.longestLine)).toEqual([5, 5]);
  });

  it("shows a Player only their own completed Destination tickets", () => {
    const state = testState({
      claims: { AB: 'p1', BC: 'p1', DE: 'p2' },
      players: [player('p1', { tickets: ['t-AC', 't-AE'] }), player('p2', { tickets: ['t-AB', 't-CE'] })],
    });
    expect(view(state, 'p1').ticketsCompleted).toEqual(['t-AC']);
    expect(view(state, 'p2').ticketsCompleted).toEqual([]);
    expect(JSON.stringify(view(state, 'p2'))).not.toContain('t-AC');
  });

  it('says how many pending Destination tickets must be kept', () => {
    const start = setup(config(7, 2));
    expect(view(start, 'p1').keepAtLeast).toBe(2);
    const pending = (pendingTickets: string[]) => testState({ players: [player('p1', { pendingTickets }), player('p2')] });
    expect(view(pending(['t-AC', 't-AE']), 'p1').keepAtLeast).toBe(1);
    expect(view(pending(['t-AC', 't-AE']), 'p2').keepAtLeast).toBe(0);
    expect(view(pending([]), 'p1').keepAtLeast).toBe(0);
  });

  it('shows every Player how many Train cards the current Player has drawn this Turn', () => {
    const state = testState();
    expect(view(state, 'p1').drawsThisTurn).toBe(0);
    const drawn = apply(state, 'p1', { type: 'drawDeck' });
    if (!drawn.ok) throw new Error(drawn.error.message);
    expect(view(drawn.state, 'p1').drawsThisTurn).toBe(1);
    expect(view(drawn.state, 'p2').drawsThisTurn).toBe(1);
  });

  it("never leaks another Player's hand or tickets, the Deck order, or the random generator state", () => {
    for (let seed = 0; seed < 100; seed++) {
      const long = seed.toString(16).padStart(32, '5eed');
      const state = setup(config(seed % 2 ? seed : long, 2 + (seed % 3)));
      for (const me of state.players) {
        const json = JSON.stringify(view(state, me.id));
        for (const other of state.players.filter(p => p.id !== me.id)) {
          for (const id of [...other.tickets, ...other.pendingTickets]) expect(json).not.toContain(`"${id}"`);
        }
        for (const id of state.ticketPile) expect(json).not.toContain(`"${id}"`);
        // The Market shows 5 cards, so no run of 6 Deck cards may appear.
        for (const run of deckRuns(state, 6)) expect(json).not.toContain(run);
        for (const word of [state.rng].flat()) expect(json).not.toContain(String(word));
        expect(json).not.toContain(long);
        const hidden = keyPaths(JSON.parse(json)).filter(path =>
          /(^|\.)(rng|deck|discard|ticketPile)$/.test(path) || (/(^|\.)(hand|tickets|pendingTickets)$/.test(path) && !path.startsWith('me.')));
        expect(hidden).toEqual([]);
      }
    }
  });

  it('shares no objects with the Game state', () => {
    const state = setup(config(4, 2));
    const v = view(state, 'p1');
    expect(v.me).not.toBe(state.players[0]);
    expect(v.me.hand).not.toBe(state.players[0]!.hand);
    expect(v.market).not.toBe(state.market);
    expect(v.claims).not.toBe(state.claims);
  });

  it('does not mutate the Game state it is given', () => {
    const state = setup(config(5, 3));
    const before = JSON.stringify(state);
    view(state, 'p2');
    expect(JSON.stringify(state)).toBe(before);
  });

  it('refuses a Player who is not in the Game', () => {
    expect(() => view(setup(config(6, 2)), 'p9')).toThrow(/p9/);
  });
});
