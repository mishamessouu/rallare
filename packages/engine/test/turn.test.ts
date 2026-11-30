// End of a Turn and the Final round, through `apply`. Drawing and keeping
// Destination tickets is the Turn used here, because it is the one Turn
// that needs no Train cards.
import { describe, expect, it } from 'vitest';
import { apply } from '../src/index.js';
import type { Action, GameEvent, GameState } from '../src/index.js';
import { player, testState, tinyMap } from './fixtures.js';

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
