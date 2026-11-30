import { apply, setup, view, type Action, type GameState } from '@rallare/engine';
import { expect, it } from 'vitest';
import { tinyMap } from '../../../packages/engine/test/fixtures.js';
import { parseClientMessage } from '../src/protocol.js';

const seats = [
  { id: 'p1', name: 'Ada', color: 'red' },
  { id: 'p2', name: 'Bo', color: 'blue' },
];
const routeId = 'route-'.padEnd(65, 'r');
const map = {
  ...tinyMap,
  routes: [{ id: routeId, a: 'A', b: 'B', color: 'grey' as const, length: 1 }],
  tickets: tinyMap.tickets.map(ticket => ({ ...ticket, id: ticket.id.padEnd(65, 't') })),
};

function keepPending(state: GameState, player: string): Action {
  return { type: 'keepTickets', ticketIds: view(state, player).me.pendingTickets };
}

function checkRoundTrip(state: GameState, player: string, action: Action) {
  const expected = apply(state, player, action);
  expect(expected.ok).toBe(true);
  const message = { type: 'action', action };
  const result = parseClientMessage(JSON.stringify(message));
  expect(result).toEqual({ ok: true, message });
  if (!result.ok || result.message.type !== 'action') throw new Error('Expected an Action');
  expect(apply(state, player, result.message.action)).toEqual(expected);
}

it('round-trips long Destination ticket IDs from the Player view through the Connection', () => {
  const state = setup({ seed: 1, map, seats });
  checkRoundTrip(state, 'p1', keepPending(state, 'p1'));
});

it('round-trips a long Route ID from the Map through the Connection', () => {
  let state = setup({ seed: 1, map, seats });
  for (const seat of seats) {
    const result = apply(state, seat.id, keepPending(state, seat.id));
    if (!result.ok) throw new Error(result.error.message);
    state = result.state;
  }
  const player = view(state, 'p1').currentPlayer;
  const card = Object.entries(view(state, player).me.hand).find(([, count]) => count > 0)![0];
  checkRoundTrip(state, player, { type: 'claimRoute', routeId, cards: { [card]: 1 } });
});
