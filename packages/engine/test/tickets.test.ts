import { describe, expect, it } from 'vitest';
import { apply, view } from '../src/index.js';
import type { Action, ApplyResult, GameState } from '../src/index.js';
import { player, testState } from './fixtures.js';

const errorCode = (result: ApplyResult) => (result.ok ? null : result.error.code);

/** Apply an Action that must be legal, and return the new Game state. */
function ok(state: GameState, who: string, action: Action): GameState {
  const result = apply(state, who, action);
  if (!result.ok) throw new Error(`expected a legal Action, got ${result.error.code}: ${result.error.message}`);
  return result.state;
}

const keep = (...ticketIds: string[]): Action => ({ type: 'keepTickets', ticketIds });
const drawTickets: Action = { type: 'drawTickets' };

/** Players choose starting tickets: p1 holds t-AC, t-AE, t-BE; p2 holds t-CE, t-AB, t-BD. */
function choosing(): GameState {
  return testState({
    phase: 'choosingTickets',
    players: [
      player('p1', { pendingTickets: ['t-AC', 't-AE', 't-BE'] }),
      player('p2', { pendingTickets: ['t-CE', 't-AB', 't-BD'] }),
    ],
    ticketPile: [],
  });
}

describe('starting Destination tickets', () => {
  it('keeps the chosen tickets and returns the rest to the bottom of the ticket pile', () => {
    const state = ok(choosing(), 'p1', keep('t-AE', 't-AC'));
    const p1 = state.players[0]!;
    expect(p1.tickets).toEqual(['t-AE', 't-AC']);
    expect(p1.pendingTickets).toEqual([]);
    expect(state.ticketPile).toEqual(['t-BE']);
  });

  it('lets a Player keep all of them', () => {
    const state = ok(choosing(), 'p2', keep('t-CE', 't-AB', 't-BD'));
    expect(state.players[1]!.tickets).toEqual(['t-CE', 't-AB', 't-BD']);
    expect(state.ticketPile).toEqual([]);
  });

  it('reports the kept count as a Game event, never which tickets', () => {
    const result = apply(choosing(), 'p1', keep('t-AC', 't-AE'));
    expect(result.ok && result.events).toEqual([{ type: 'ticketsKept', player: 'p1', count: 2 }]);
  });

  it('refuses to keep fewer than the starting minimum', () => {
    expect(errorCode(apply(choosing(), 'p1', keep('t-AC')))).toBe('tooFewTicketsKept');
    expect(errorCode(apply(choosing(), 'p1', keep()))).toBe('tooFewTicketsKept');
  });

  it('uses the starting minimum from the rules config', () => {
    const state = { ...choosing(), rules: { ...choosing().rules, startingTickets: { draw: 3, keepAtLeast: 1 } } };
    expect(ok(state, 'p1', keep('t-BE')).players[0]!.tickets).toEqual(['t-BE']);
  });

  it('refuses a ticket the Player was not dealt', () => {
    expect(errorCode(apply(choosing(), 'p1', keep('t-AC', 't-CE')))).toBe('ticketNotPending');
    expect(errorCode(apply(choosing(), 'p1', keep('t-AC', 'nope')))).toBe('ticketNotPending');
  });

  it('refuses the same ticket twice', () => {
    expect(errorCode(apply(choosing(), 'p1', keep('t-AC', 't-AC')))).toBe('duplicateTicket');
  });

  it('refuses a second choice from a Player who already chose', () => {
    const state = ok(choosing(), 'p1', keep('t-AC', 't-AE'));
    expect(errorCode(apply(state, 'p1', keep('t-AC', 't-AE')))).toBe('noPendingTickets');
  });

  it('keeps the phase until every Player has chosen, in any order', () => {
    let state = ok(choosing(), 'p2', keep('t-CE', 't-AB'));
    expect(state.phase).toBe('choosingTickets');
    state = ok(state, 'p1', keep('t-AC', 't-AE'));
    expect(state.phase).toBe('playing');
  });

  it('starts play with the Player that setup picked', () => {
    let state = { ...choosing(), current: 1 };
    state = ok(state, 'p1', keep('t-AC', 't-AE'));
    state = ok(state, 'p2', keep('t-CE', 't-AB'));
    expect(state.current).toBe(1);
    expect(state.drawsThisTurn).toBe(0);
  });

  it('returns tickets in the order the Players chose', () => {
    const p1First = ok(ok(choosing(), 'p1', keep('t-AC', 't-AE')), 'p2', keep('t-CE', 't-AB'));
    const p2First = ok(ok(choosing(), 'p2', keep('t-CE', 't-AB')), 'p1', keep('t-AC', 't-AE'));
    expect(p1First.ticketPile).toEqual(['t-BE', 't-BD']);
    expect(p2First.ticketPile).toEqual(['t-BD', 't-BE']);
  });

  it('shows a Player their own kept tickets, and only the count to others', () => {
    const state = ok(choosing(), 'p1', keep('t-AC', 't-AE'));
    expect(view(state, 'p1').me.tickets).toEqual(['t-AC', 't-AE']);
    const json = JSON.stringify(view(state, 'p2'));
    expect(json).not.toContain('t-AC');
    expect(view(state, 'p2').opponents[0]).toMatchObject({ ticketCount: 2, pendingTicketCount: 0 });
  });

  it('does not mutate the Game state it is given', () => {
    const state = choosing();
    const before = JSON.stringify(state);
    apply(state, 'p1', keep('t-AC', 't-AE'));
    expect(JSON.stringify(state)).toBe(before);
  });
});

describe('drawing Destination tickets mid-Game', () => {
  it('puts the top 3 tickets of the pile in pendingTickets', () => {
    const result = apply(testState(), 'p1', drawTickets);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.players[0]!.pendingTickets).toEqual(['t-AC', 't-AE', 't-BE']);
    expect(result.state.ticketPile).toEqual(['t-CE', 't-AB', 't-BD']);
    expect(result.events).toEqual([{ type: 'ticketsDrawn', player: 'p1', count: 3 }]);
  });

  it('keeps the Turn until the Player keeps tickets', () => {
    const state = ok(testState(), 'p1', drawTickets);
    expect(state.current).toBe(0);
  });

  it('draws what is there when fewer than 3 are left', () => {
    const state = ok(testState({ ticketPile: ['t-AB', 't-BD'] }), 'p1', drawTickets);
    expect(state.players[0]!.pendingTickets).toEqual(['t-AB', 't-BD']);
    expect(state.ticketPile).toEqual([]);
  });

  it('lets a Player keep all drawn tickets when fewer were drawn than the minimum', () => {
    const start = testState({ ticketPile: ['t-AB'] });
    const rules = { ...start.rules, ticketDraw: { draw: 3, keepAtLeast: 2 } };
    const state = ok(ok({ ...start, rules }, 'p1', drawTickets), 'p1', keep('t-AB'));
    expect(state.players[0]!.tickets).toEqual(['t-AB']);
  });

  it('refuses to draw from an empty ticket pile', () => {
    expect(errorCode(apply(testState({ ticketPile: [] }), 'p1', drawTickets))).toBe('noTicketsLeft');
  });

  it('keeps at least 1, returns the rest to the bottom, and passes the Turn', () => {
    let state = ok(testState(), 'p1', drawTickets);
    const result = apply(state, 'p1', keep('t-BE'));
    expect(result.ok && result.events).toEqual([{ type: 'ticketsKept', player: 'p1', count: 1 }]);
    state = ok(state, 'p1', keep('t-BE'));
    expect(state.players[0]!.tickets).toEqual(['t-BE']);
    expect(state.players[0]!.pendingTickets).toEqual([]);
    expect(state.ticketPile).toEqual(['t-CE', 't-AB', 't-BD', 't-AC', 't-AE']);
    expect(state.current).toBe(1);
  });

  it('adds new tickets to the ones the Player already holds', () => {
    const start = testState({ players: [player('p1', { tickets: ['t-BD'] }), player('p2')], ticketPile: ['t-AC', 't-AE'] });
    const state = ok(ok(start, 'p1', drawTickets), 'p1', keep('t-AC', 't-AE'));
    expect(state.players[0]!.tickets).toEqual(['t-BD', 't-AC', 't-AE']);
  });

  it('refuses to keep none', () => {
    const state = ok(testState(), 'p1', drawTickets);
    expect(errorCode(apply(state, 'p1', keep()))).toBe('tooFewTicketsKept');
  });

  it('refuses to keep a ticket that was not drawn', () => {
    const state = ok(testState(), 'p1', drawTickets);
    expect(errorCode(apply(state, 'p1', keep('t-CE')))).toBe('ticketNotPending');
  });

  it('refuses keepTickets with nothing drawn', () => {
    expect(errorCode(apply(testState(), 'p1', keep('t-AC')))).toBe('noPendingTickets');
  });

  it('allows nothing but keeping tickets while tickets are pending', () => {
    const state = ok(testState(), 'p1', drawTickets);
    const others: Action[] = [
      { type: 'drawTickets' },
      { type: 'drawDeck' },
      { type: 'drawMarket', index: 0 },
      { type: 'claimRoute', routeId: 'BD1', cards: { green: 1 } },
    ];
    for (const action of others) expect(errorCode(apply(state, 'p1', action))).toBe('ticketsPending');
  });

  it('keeps every Destination ticket in exactly one place', () => {
    const all = testState().ticketPile.slice().sort();
    let state = ok(testState(), 'p1', drawTickets);
    state = ok(state, 'p1', keep('t-AE'));
    state = ok(state, 'p2', drawTickets);
    state = ok(state, 'p2', keep('t-AB', 't-BD'));
    const everywhere = [...state.ticketPile, ...state.players.flatMap(p => [...p.tickets, ...p.pendingTickets])];
    expect(everywhere.sort()).toEqual(all);
  });

  it('hides drawn tickets from the other Players', () => {
    const state = ok(testState(), 'p1', drawTickets);
    const json = JSON.stringify(view(state, 'p2'));
    for (const id of ['t-AC', 't-AE', 't-BE']) expect(json).not.toContain(id);
    expect(view(state, 'p2').opponents[0]!.pendingTicketCount).toBe(3);
  });
});
