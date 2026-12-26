import { expect, it } from 'vitest';
import { apply, CARD_COLORS, legalActions, setup, type Action, type Card, type GameState, type PlayerState } from '../src/index.js';
import { tinyMap } from './fixtures.js';

const colours: Card[] = [...CARD_COLORS, 'wild'];
const map = { ...tinyMap, routes: tinyMap.routes.filter(route => route.length <= 2) };
const claimCandidates: Action[] = [];
for (const route of map.routes) {
  for (const first of colours) {
    if (route.length === 1) {
      claimCandidates.push({ type: 'claimRoute', routeId: route.id, cards: { [first]: 1 } });
    } else {
      for (const second of colours) {
        const cards = first === second ? { [first]: 2 } : { [first]: 1, [second]: 1 };
        claimCandidates.push({ type: 'claimRoute', routeId: route.id, cards });
      }
    }
  }
}

function candidates(state: GameState, player: PlayerState): Action[] {
  let subsets: string[][] = [[]];
  for (const id of player.pendingTickets) subsets = subsets.concat(subsets.map(subset => [id, ...subset]));
  return [
    ...claimCandidates, { type: 'drawTickets' }, { type: 'drawDeck' },
    ...state.market.map((_, index) => ({ type: 'drawMarket' as const, index })),
    ...subsets.map(ticketIds => ({ type: 'keepTickets' as const, ticketIds })),
  ];
}

function key(action: Action): string {
  if (action.type === 'claimRoute') return JSON.stringify([action.routeId, colours.map(colour => action.cards[colour] ?? 0)]);
  if (action.type === 'keepTickets') return JSON.stringify([action.type, [...action.ticketIds].sort()]);
  return JSON.stringify(action);
}

it('lists exactly the Actions apply accepts at each step of 100 seeded Games', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const seats = ['red', 'blue', 'green', 'yellow'].slice(0, 2 + seed % 3).map(id => ({ id, name: id, color: id }));
    let state = setup({ seed, map, seats, rules: { trainPieces: 3, finalRoundAt: seed % 3, cardsPerColor: 2, wildCards: 4,
      startingHand: 2, startingTickets: seats.length === 2 ? { draw: 3, keepAtLeast: 2 } : { draw: 1, keepAtLeast: 1 },
    } });
    let driver = seed;
    for (let step = 0; ; step++) {
      const context = `Seed ${seed}, Action ${step}`;
      expect(step, context).toBeLessThan(300);
      const next: GameState[] = [];
      for (const player of state.players) {
        const listed = legalActions(state, player.id);
        const accepted = candidates(state, player).filter(action => apply(state, player.id, action).ok);
        expect(listed.map(key).sort(), `${context}, ${player.id}`).toEqual([...new Set(accepted.map(key))].sort());
        for (const action of listed) {
          const result = apply(state, player.id, action);
          if (!result.ok) throw new Error(`${context}: ${result.error.message}`);
          next.push(result.state);
        }
      }
      expect(next.length === 0, context).toBe(state.phase === 'ended');
      if (!next.length) break;
      driver = (Math.imul(driver, 1664525) + 1013904223) >>> 0;
      state = next[Math.floor((driver / 2 ** 32) * next.length)]!;
    }
  }
});
