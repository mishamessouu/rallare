// The end of a Turn and the Final round. Implementation, not interface:
// every Action that ends a Turn calls `endTurn`, and callers go through `apply`.
import type { GameEvent, GameState } from './types.js';

export interface TurnEnd {
  state: GameState;
  events: GameEvent[];
}

/**
 * End the current Player's Turn. Never mutates `state`.
 * - Before the Final round: if the Player ends with `finalRoundAt` Train
 *   pieces or fewer, the Final round starts, and every Player, this one
 *   too, gets one more Turn.
 * - In the Final round: count down the Turns left, and end the Game after
 *   the last one.
 * The Turn then passes clockwise in seat order, unless the Game ended.
 */
export function endTurn(state: GameState): TurnEnd {
  const events: GameEvent[] = [];
  const mover = state.players[state.current];
  let { phase, finalTurnsLeft } = state;

  if (phase === 'finalRound' && finalTurnsLeft !== null) {
    finalTurnsLeft -= 1;
    if (finalTurnsLeft <= 0) {
      events.push({ type: 'gameEnded' });
      return { state: { ...state, phase: 'ended', finalTurnsLeft: 0, drawsThisTurn: 0 }, events };
    }
  } else if (phase === 'playing' && mover && mover.trainPieces <= state.rules.finalRoundAt) {
    phase = 'finalRound';
    finalTurnsLeft = state.players.length;
    events.push({ type: 'finalRoundStarted', by: mover.id });
  }

  const current = (state.current + 1) % state.players.length;
  return { state: { ...state, phase, finalTurnsLeft, current, drawsThisTurn: 0 }, events };
}
