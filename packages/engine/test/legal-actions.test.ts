import { expect, it } from 'vitest';
import { legalActions } from '../src/index.js';
import { hand, player, testState } from './fixtures.js';

it('offers every starting Destination ticket choice, even outside Turn order', () => {
  const state = testState({ phase: 'choosingTickets', players: [player('first'), player('second', {
    pendingTickets: ['a', 'b', 'c'],
  })] });
  expect(legalActions(state, 'second')).toEqual(expect.arrayContaining([
    ['a', 'b'], ['a', 'c'], ['b', 'c'], ['a', 'b', 'c'],
  ].map(ticketIds => ({ type: 'keepTickets', ticketIds }))));
  expect(legalActions(state, 'second')).toHaveLength(4);
  expect(legalActions(state, 'first')).toEqual([]);
  expect(legalActions(state, 'unknown')).toEqual([]);
  expect(legalActions({ ...state, phase: 'ended' }, 'second')).toEqual([]);
});

it('offers only the draws left in this Turn and Market positions remain distinct', () => {
  const state = testState({ deck: [], discard: ['red'], market: ['green', 'wild', 'green'] });
  const draws = [{ type: 'drawDeck' }, { type: 'drawMarket', index: 0 }, { type: 'drawMarket', index: 2 }];
  expect(legalActions(state, 'p2')).toEqual([]);
  expect(legalActions(state, 'p1')).toEqual(expect.arrayContaining([...draws, { type: 'drawTickets' }, { type: 'drawMarket', index: 1 }]));
  const second = legalActions({ ...state, drawsThisTurn: 1 }, 'p1');
  expect(second).toHaveLength(draws.length);
  expect(second).toEqual(expect.arrayContaining(draws));
  expect(legalActions({ ...state, discard: [], market: [], ticketPile: ['last'] }, 'p1')).toEqual([{ type: 'drawTickets' }]);
});

it('requires the current Player to keep pending Destination tickets before acting', () => {
  const state = testState({ phase: 'finalRound', players: [player('p1', { pendingTickets: ['last'] }), player('p2')] });
  state.rules = { ...state.rules, ticketDraw: { draw: 3, keepAtLeast: 2 } };
  expect(legalActions(state, 'p1')).toEqual([{ type: 'keepTickets', ticketIds: ['last'] }]);
});

it('lists each affordable payment once, including an all-Wild payment on a Grey route', () => {
  const state = testState({ players: [player('p1', { trainPieces: 3, hand: hand({ red: 3, blue: 1, wild: 2 }) }), player('p2')],
    claims: { BD1: 'p2' } });
  const claims = legalActions(state, 'p1').filter(action => action.type === 'claimRoute');
  const expected = [
    ...[{ red: 3 }, { red: 2, wild: 1 }, { red: 1, wild: 2 }].map(cards => ({ type: 'claimRoute', routeId: 'AB', cards })),
    ...[{ red: 2 }, { red: 1, wild: 1 }, { blue: 1, wild: 1 }, { wild: 2 }].map(cards => ({ type: 'claimRoute', routeId: 'BC', cards })),
  ];
  expect(claims).toEqual(expect.arrayContaining(expected));
  expect(claims).toHaveLength(expected.length);
});
