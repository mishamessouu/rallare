// Draw and keep Destination tickets, at the start and mid-Game. Issue #5.
import { endTurn } from '../turn.js';
import { fail, type ActionHandler } from './handler.js';
import type { Action, GameState, PlayerState, TicketId } from '../types.js';

/** Draw up to `ticketDraw.draw` tickets from the top of the pile. The Turn waits for keepTickets. */
export const drawTickets: ActionHandler<'drawTickets'> = (state, player) => {
  if (state.ticketPile.length === 0) return fail('noTicketsLeft', 'the Destination ticket pile is empty');
  const me = state.players[player] as PlayerState;
  const drawn = state.ticketPile.slice(0, state.rules.ticketDraw.draw);
  const next: GameState = {
    ...state,
    ticketPile: state.ticketPile.slice(drawn.length),
    players: replace(state.players, player, { ...me, pendingTickets: drawn }),
  };
  return { ok: true, state: next, events: [{ type: 'ticketsDrawn', player: me.id, count: drawn.length }] };
};

/**
 * Keep some of the pending tickets and return the rest to the bottom of the
 * pile, in the order they were drawn. At the start, the phase becomes
 * `playing` once every Player has chosen. Mid-Game, this ends the Turn.
 */
export const keepTickets: ActionHandler<'keepTickets'> = (state, player, action) => {
  const me = state.players[player] as PlayerState;
  const pending = me.pendingTickets;
  if (pending.length === 0) return fail('noPendingTickets', 'there are no drawn Destination tickets to keep');
  const kept = action.ticketIds;
  if (new Set(kept).size !== kept.length) return fail('duplicateTicket', 'a Destination ticket is kept twice');
  const stray = kept.find(id => !pending.includes(id));
  if (stray !== undefined) return fail('ticketNotPending', `${stray} is not one of the drawn Destination tickets`);
  const starting = state.phase === 'choosingTickets';
  const minimum = minimumKept(state, pending);
  if (kept.length < minimum) return fail('tooFewTicketsKept', `keep at least ${minimum} Destination tickets`);

  const players = replace(state.players, player, { ...me, tickets: [...me.tickets, ...kept], pendingTickets: [] });
  const next: GameState = {
    ...state,
    players,
    ticketPile: [...state.ticketPile, ...pending.filter(id => !kept.includes(id))],
  };
  const events = [{ type: 'ticketsKept', player: me.id, count: kept.length } as const];
  if (starting) {
    const everyoneChose = players.every(p => p.pendingTickets.length === 0);
    return { ok: true, state: everyoneChose ? { ...next, phase: 'playing' } : next, events };
  }
  const end = endTurn(next);
  return { ok: true, state: end.state, events: [...events, ...end.events] };
};

function replace(players: PlayerState[], index: number, player: PlayerState): PlayerState[] {
  return players.map((p, i) => (i === index ? player : p));
}

/** How many of these pending tickets must be kept: never more than there are. */
export function minimumKept(state: GameState, pending: TicketId[]): number {
  const rules = state.phase === 'choosingTickets' ? state.rules.startingTickets : state.rules.ticketDraw;
  return Math.min(rules.keepAtLeast, pending.length);
}

export function ticketChoices(state: GameState, pending: TicketId[]): Action[] {
  if (!pending.length) return [];
  const minimum = minimumKept(state, pending);
  const choices: Action[] = [];
  const kept: TicketId[] = [];
  function visit(index: number): void {
    if (kept.length + pending.length - index < minimum) return;
    if (index === pending.length) {
      choices.push({ type: 'keepTickets', ticketIds: [...kept] });
      return;
    }
    kept.push(pending[index]!);
    visit(index + 1);
    kept.pop();
    visit(index + 1);
  }
  visit(0);
  return choices;
}
