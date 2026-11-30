// The Rules interface (ADR-0001): five pure functions. Everything else in
// the engine is implementation. Callers and tests use only these.
import { drawDeck, drawMarket } from './actions/draw.js';
import { claimRoute } from './actions/claim.js';
import { drawTickets, keepTickets } from './actions/tickets.js';
import { fail } from './actions/handler.js';
import type { Action, ApplyResult, FinalScore, GameConfig, GameState, PlayerId, PlayerView } from './types.js';

/** Start a Game from a Seed, a Map, and the Seats. Issue #2. */
export function setup(_config: GameConfig): GameState {
  throw new Error('not built yet: setup (issue #2)');
}

/**
 * Apply one Player's Action. Never mutates `state`. Returns the new Game
 * state and the Game events, or an error that says why the Action is illegal.
 */
export function apply(state: GameState, player: PlayerId, action: Action): ApplyResult {
  const index = state.players.findIndex(p => p.id === player);
  if (index < 0) return fail('unknownPlayer', `no such Player: ${player}`);
  if (state.phase === 'ended') return fail('gameEnded', 'the Game has ended');
  // While Players choose their starting Destination tickets, everyone acts
  // at once, and keeping tickets is the only legal Action.
  if (state.phase === 'choosingTickets') {
    if (action.type !== 'keepTickets') {
      return fail('wrongPhase', 'only keepTickets while Players choose their starting Destination tickets');
    }
  } else if (index !== state.current) {
    return fail('notYourTurn', `not your Turn: it is ${state.players[state.current]?.id}'s Turn`);
  }
  switch (action.type) {
    case 'drawMarket': return drawMarket(state, index, action);
    case 'drawDeck': return drawDeck(state, index, action);
    case 'claimRoute': return claimRoute(state, index, action);
    case 'drawTickets': return drawTickets(state, index, action);
    case 'keepTickets': return keepTickets(state, index, action);
  }
}

/** What one Player may see. Never another Player's hand or tickets. Issue #2. */
export function view(_state: GameState, _player: PlayerId): PlayerView {
  throw new Error('not built yet: view (issue #2)');
}

/** Every legal Action for this Player right now. Issue #10. */
export function legalActions(_state: GameState, _player: PlayerId): Action[] {
  throw new Error('not built yet: legalActions (issue #10)');
}

/** The Final scores. Issue #6. */
export function score(_state: GameState): FinalScore[] {
  throw new Error('not built yet: score (issue #6)');
}
