// The end of a Turn and the Final round. Implementation, not interface:
// every Action that ends a Turn calls `endTurn`, and callers go through `apply`.
import { canClaimAny } from './claim-check.js';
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
 * A Player who cannot act is skipped, and that skipped Turn counts as a
 * Turn. If no Player can act, the Game ends at once.
 */
export function endTurn(state: GameState): TurnEnd {
  const events: GameEvent[] = [];
  let next = passTurn(state, events);
  if (next.phase === 'ended') return { state: next, events };
  if (!next.players.some((_, i) => canAct(next, i))) {
    events.push({ type: 'gameEnded' });
    // An ended Game has no Final round Turns left. Before the Final round the count stays null.
    const finalTurnsLeft = next.finalTurnsLeft === null ? null : 0;
    return { state: { ...next, phase: 'ended', finalTurnsLeft }, events };
  }
  while (next.phase !== 'ended' && !canAct(next, next.current)) {
    events.push({ type: 'turnSkipped', player: next.players[next.current]!.id });
    next = passTurn(next, events);
  }
  return { state: next, events };
}

function passTurn(state: GameState, events: GameEvent[]): GameState {
  const mover = state.players[state.current];
  let { phase, finalTurnsLeft } = state;

  if (phase === 'finalRound' && finalTurnsLeft !== null) {
    finalTurnsLeft -= 1;
    if (finalTurnsLeft <= 0) {
      events.push({ type: 'gameEnded' });
      return { ...state, phase: 'ended', finalTurnsLeft: 0, drawsThisTurn: 0 };
    }
  } else if (phase === 'playing' && mover && mover.trainPieces <= state.rules.finalRoundAt) {
    phase = 'finalRound';
    finalTurnsLeft = state.players.length;
    events.push({ type: 'finalRoundStarted', by: mover.id });
  }

  const current = (state.current + 1) % state.players.length;
  return { ...state, phase, finalTurnsLeft, current, drawsThisTurn: 0 };
}

/**
 * True if this Player has a legal Action at the start of a Turn: keep
 * pending tickets, draw a Train card, draw Destination tickets, or claim a Route.
 */
function canAct(state: GameState, player: number): boolean {
  if (state.players[player]!.pendingTickets.length > 0) return true;
  if (state.deck.length > 0 || state.discard.length > 0 || state.market.length > 0) return true;
  if (state.ticketPile.length > 0) return true;
  return canClaimAny(state, player);
}
