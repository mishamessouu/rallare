// End of a Turn and the Final round, through `apply`. Drawing and keeping
// Destination tickets is the Turn used here, because it is the one Turn
// that needs no Train cards.
import { describe, expect, it } from 'vitest';
import { apply, view } from '../src/index.js';
import type { Action, Card, GameEvent, GameState } from '../src/index.js';
import { hand, player, testState, tinyMap } from './fixtures.js';

/** Play one full Turn for the current Player: draw tickets, keep the first. Returns the state and its events. */
function playTurn(state: GameState): { state: GameState; events: GameEvent[] } {
  const who = state.players[state.current]!.id;
  const drawn = apply(state, who, { type: 'drawTickets' });
  if (!drawn.ok) throw new Error(drawn.error.code);
  const pending = drawn.state.players[drawn.state.current]!.pendingTickets;
  const kept = apply(drawn.state, who, { type: 'keepTickets', ticketIds: [pending[0]!] });
  if (!kept.ok) throw new Error(kept.error.code);
  return { state: kept.state, events: [...drawn.events, ...kept.events] };
}

/** Three Players on a ticket pile that never runs dry in these tests. */
function threePlayers(pieces: [number, number, number], current = 0): GameState {
  const pile = Array.from({ length: 4 }, () => tinyMap.tickets.map(t => t.id)).flat();
  return testState({
    players: [player('p1', { trainPieces: pieces[0] }), player('p2', { trainPieces: pieces[1] }), player('p3', { trainPieces: pieces[2] })],
    current,
    ticketPile: pile,
  });
}

const currentId = (state: GameState) => state.players[state.current]!.id;

describe('end of a Turn', () => {
  it('passes the Turn clockwise in seat order and wraps around', () => {
    let state = threePlayers([45, 45, 45], 1);
    const order: string[] = [];
    for (let i = 0; i < 4; i++) {
      state = playTurn(state).state;
      order.push(currentId(state));
    }
    expect(order).toEqual(['p3', 'p1', 'p2', 'p3']);
  });

  it('rejects the old Player once the Turn has passed', () => {
    const state = playTurn(testState()).state;
    const result = apply(state, 'p1', { type: 'drawTickets' });
    expect(result.ok ? null : result.error.code).toBe('notYourTurn');
  });
});

describe('Final round', () => {
  it('does not start while every Player has more than 2 Train pieces', () => {
    const { state, events } = playTurn(threePlayers([3, 3, 3]));
    expect(state.phase).toBe('playing');
    expect(state.finalTurnsLeft).toBeNull();
    expect(events.map(e => e.type)).not.toContain('finalRoundStarted');
  });

  it('starts when a Player ends a Turn with 2 or fewer Train pieces', () => {
    const { state, events } = playTurn(threePlayers([2, 45, 45]));
    expect(state.phase).toBe('finalRound');
    expect(events).toContainEqual({ type: 'finalRoundStarted', by: 'p1' });
  });

  it('starts at the number in the rules config', () => {
    const start = threePlayers([5, 45, 45]);
    const { state } = playTurn({ ...start, rules: { ...start.rules, finalRoundAt: 5 } });
    expect(state.phase).toBe('finalRound');
  });

  it('gives every Player, the one who started it too, exactly one more Turn', () => {
    let state = threePlayers([45, 0, 45], 1);
    state = playTurn(state).state; // p2 ends with 0 pieces: the Final round starts.
    const played: string[] = [];
    let ended: GameEvent[] = [];
    while (state.phase !== 'ended') {
      played.push(currentId(state));
      const turn = playTurn(state);
      state = turn.state;
      ended = turn.events;
      expect(played.length).toBeLessThanOrEqual(3);
    }
    expect(played).toEqual(['p3', 'p1', 'p2']);
    expect(ended).toContainEqual({ type: 'gameEnded' });
  });

  it('counts the Turns left down to the end', () => {
    let state = playTurn(threePlayers([1, 45, 45])).state;
    const left: (number | null)[] = [state.finalTurnsLeft];
    while (state.phase !== 'ended') {
      state = playTurn(state).state;
      left.push(state.finalTurnsLeft);
    }
    expect(left).toEqual([3, 2, 1, 0]);
  });

  it('starts only once, even when another Player also runs low', () => {
    let state = playTurn(threePlayers([2, 1, 45])).state;
    const turn = playTurn(state);
    state = turn.state;
    expect(turn.events.map(e => e.type)).not.toContain('finalRoundStarted');
    expect(state.finalTurnsLeft).toBe(2);
  });

  it('rejects every Action after the last Turn', () => {
    let state = playTurn(testState({ players: [player('p1', { trainPieces: 2 }), player('p2')] })).state;
    state = playTurn(state).state;
    state = playTurn(state).state;
    expect(state.phase).toBe('ended');
    for (const who of ['p1', 'p2']) {
      const result = apply(state, who, { type: 'drawTickets' } as Action);
      expect(result.ok ? null : result.error.code).toBe('gameEnded');
    }
  });
});

describe('a Player who cannot act', () => {
  // The table is bare: no Deck, no discard pile, no tickets, one red card in the Market.
  const bare = (p1: Parameters<typeof player>[1], p2: Parameters<typeof player>[1] = {}) =>
    testState({ deck: [], discard: [], market: ['red'], ticketPile: [], players: [player('p1', p1), player('p2', p2)] });

  it('is skipped, and the Turn comes back to the Player who can act', () => {
    // p2 holds no cards and nothing is left to draw. p1 can claim A-B after the draw.
    const result = apply(bare({ hand: hand({ red: 2 }) }), 'p1', { type: 'drawMarket', index: 0 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.events).toContainEqual({ type: 'turnSkipped', player: 'p2' });
    expect(result.state.current).toBe(0);
    expect(result.state.phase).toBe('playing');
    // The claim puts cards back on the table, so p2 can draw again.
    const claimed = apply(result.state, 'p1', { type: 'claimRoute', routeId: 'AB', cards: { red: 3 } });
    expect(claimed.ok && claimed.state.current).toBe(1);
    expect(claimed.ok && claimed.events.map(e => e.type)).not.toContain('turnSkipped');
  });

  it('ends the Game at once when no Player can act', () => {
    const result = apply(bare({}), 'p1', { type: 'drawMarket', index: 0 });
    expect(result.ok && result.state.phase).toBe('ended');
    expect(result.ok && result.events).toContainEqual({ type: 'gameEnded' });
    expect(result.ok && result.events.map(e => e.type)).not.toContain('turnSkipped');
  });

  it('loses the last Turn of the Final round when skipped', () => {
    // p1 draws with 2 Train pieces: the Final round starts, p2 is skipped, and p1 plays the last Turn.
    const start = bare({ hand: hand({ red: 1 }), trainPieces: 2 });
    const result = apply(start, 'p1', { type: 'drawMarket', index: 0 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.events.map(e => e.type)).toEqual(['cardDrawn', 'finalRoundStarted', 'turnSkipped']);
    expect(result.state.current).toBe(0);
    expect(result.state.finalTurnsLeft).toBe(1);
    const last = apply(result.state, 'p1', { type: 'claimRoute', routeId: 'BC', cards: { red: 2 } });
    expect(last.ok && last.state.phase).toBe('ended');
  });

  it('leaves no Final round Turns when nobody can act after the last Market card', () => {
    // Two Final round Turns are left. p1 takes the last card, and neither Player can claim.
    const start = { ...bare({}), phase: 'finalRound' as const, finalTurnsLeft: 2 };
    const result = apply(start, 'p1', { type: 'drawMarket', index: 0 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.events).toContainEqual({ type: 'gameEnded' });
    expect(result.state.phase).toBe('ended');
    expect(result.state.finalTurnsLeft).toBe(0);
    for (const id of ['p1', 'p2']) expect(view(result.state, id).finalTurnsLeft).toBe(0);
  });

  it('leaves no Final round Turns when the Final round starts on a Turn after which nobody can act', () => {
    // p1 ends the Turn with 2 Train pieces: the Final round starts, and then nobody can act.
    const result = apply(bare({ trainPieces: 2 }), 'p1', { type: 'drawMarket', index: 0 });
    expect(result.ok && result.events.map(e => e.type)).toEqual(['cardDrawn', 'finalRoundStarted', 'gameEnded']);
    expect(result.ok && view(result.state, 'p2').finalTurnsLeft).toBe(0);
  });

  it('keeps no Final round count when the Game ends before the Final round', () => {
    const result = apply(bare({}), 'p1', { type: 'drawMarket', index: 0 });
    expect(result.ok && result.state.phase).toBe('ended');
    expect(result.ok && view(result.state, 'p1').finalTurnsLeft).toBeNull();
  });

  it('is not skipped while any one Action is left', () => {
    // p1 draws tickets and keeps all of them. Then p2 has exactly one kind of Action left.
    const empty = { deck: [], discard: [], market: [] as Card[] };
    const cases: [string, Partial<GameState>, Parameters<typeof player>[1]][] = [
      ['Destination tickets to draw', { ...empty, ticketPile: ['t-AC', 't-AE', 't-BE', 't-CE'] }, {}],
      ['a Market card to take', { ...empty, market: ['red'], ticketPile: ['t-AC', 't-AE', 't-BE'] }, {}],
      ['a claim paid with Wild cards', { ...empty, ticketPile: ['t-AC', 't-AE', 't-BE'] }, { hand: hand({ red: 1, wild: 2 }) }],
    ];
    for (const [name, table, p2] of cases) {
      const start = testState({ ...table, players: [player('p1'), player('p2', p2)] });
      const drawn = apply(start, 'p1', { type: 'drawTickets' });
      if (!drawn.ok) throw new Error(drawn.error.code);
      const kept = apply(drawn.state, 'p1', { type: 'keepTickets', ticketIds: drawn.state.players[0]!.pendingTickets });
      expect(kept.ok && [kept.state.phase, kept.state.current], name).toEqual(['playing', 1]);
    }
  });
});
