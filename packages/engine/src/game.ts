// The Rules interface (ADR-0001): five pure functions. Everything else in
// the engine is implementation. Callers and tests use only these.
import { drawDeck, drawMarket } from './actions/draw.js';
import { claimRoute } from './actions/claim.js';
import { drawTickets, keepTickets, ticketChoices } from './actions/tickets.js';
import { fail } from './actions/handler.js';
import { claimChoices } from './claim-check.js';
import { setupGame } from './setup.js';
import { finalScores } from './score.js';
import { playerView } from './view.js';
import type { Action, ApplyResult, FinalScore, GameConfig, GameState, PlayerId, PlayerView } from './types.js';

/**
 * Start a Game from a Seed, a Map, and the Seats. Never mutates `config`.
 * Throws an Error when the config cannot start a Game.
 */
export function setup(config: GameConfig): GameState {
  return setupGame(config);
}

/**
 * Apply one Player's Action. Never mutates `state`. Returns the new Game
 * state and the Game events, or an error that says why the Action is illegal.
 * A malformed Action gets `invalidAction`; it never throws.
 */
export function apply(state: GameState, player: PlayerId, action: Action): ApplyResult {
  const index = state.players.findIndex(p => p.id === player);
  if (index < 0) return fail('unknownPlayer', `no such Player: ${player}`);
  if (state.phase === 'ended') return fail('gameEnded', 'the Game has ended');
  if (!isAction(action)) return fail('invalidAction', 'this is not an Action');
  // While Players choose their starting Destination tickets, everyone acts
  // at once, and keeping tickets is the only legal Action.
  if (state.phase === 'choosingTickets') {
    if (action.type !== 'keepTickets') {
      return fail('wrongPhase', 'only keepTickets while Players choose their starting Destination tickets');
    }
  } else if (index !== state.current) {
    return fail('notYourTurn', `not your Turn: it is ${state.players[state.current]?.id}'s Turn`);
  } else if (state.players[index]!.pendingTickets.length > 0 && action.type !== 'keepTickets') {
    // A Player who drew Destination tickets must keep some before anything else.
    return fail('ticketsPending', 'keep Destination tickets first');
  } else if (state.drawsThisTurn > 0 && action.type !== 'drawMarket' && action.type !== 'drawDeck') {
    // A Player who took one Train card must take the second before anything else.
    return fail('drawInProgress', 'draw a second Train card first');
  }
  switch (action.type) {
    case 'drawMarket': return drawMarket(state, index, action);
    case 'drawDeck': return drawDeck(state, index, action);
    case 'claimRoute': return claimRoute(state, index, action);
    case 'drawTickets': return drawTickets(state, index, action);
    case 'keepTickets': return keepTickets(state, index, action);
    default: return action satisfies never;
  }
}

/** Actions arrive as JSON from the network, so check the shape. The cards of a Claim have their own check. */
function isAction(value: unknown): value is Action {
  if (typeof value !== 'object' || value === null) return false;
  const action = value as Record<string, unknown>;
  switch (action.type) {
    case 'drawDeck': case 'drawTickets': return true;
    case 'drawMarket': return typeof action.index === 'number';
    case 'claimRoute': return typeof action.routeId === 'string';
    case 'keepTickets': return Array.isArray(action.ticketIds) && action.ticketIds.every(id => typeof id === 'string');
    default: return false;
  }
}

/**
 * What one Player may see. Never another Player's hand or Destination
 * tickets, the Deck order, or the random generator state. Throws an Error
 * for a Player who is not in the Game.
 */
export function view(state: GameState, player: PlayerId): PlayerView {
  return playerView(state, player);
}

/** Every legal Action for this Player, once per payment or subset of Destination tickets. */
export function legalActions(state: GameState, player: PlayerId): Action[] {
  const me = state.players.find(candidate => candidate.id === player);
  if (!me || state.phase === 'ended') return [];
  if (state.phase !== 'choosingTickets' && me !== state.players[state.current]) return [];
  if (state.phase === 'choosingTickets' || me.pendingTickets.length) return ticketChoices(state, me.pendingTickets);
  const actions: Action[] = [];
  if (state.deck.length || state.discard.length) actions.push({ type: 'drawDeck' });
  state.market.forEach((card, index) => {
    if (card !== 'wild' || state.drawsThisTurn === 0) actions.push({ type: 'drawMarket', index });
  });
  if (state.drawsThisTurn > 0) return actions;
  if (state.ticketPile.length) actions.push({ type: 'drawTickets' });
  return [...actions, ...claimChoices(state, me)];
}

/**
 * The Final score of every Player, in seat order, with each Player's rank.
 * Meant for an ended Game; on an earlier state it scores the Game as it
 * stands. Never mutates `state`.
 */
export function score(state: GameState): FinalScore[] {
  return finalScores(state);
}
