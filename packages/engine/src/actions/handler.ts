import type { Action, ApplyResult, GameState, RuleErrorCode } from '../types.js';

/**
 * One Action's rule, inside the engine. Not part of the Rules interface:
 * callers and tests go through `apply` in game.ts.
 * `player` is an index into state.players. `apply` has already checked that
 * the Player exists, the Game has not ended, and it is that Player's Turn.
 * While Players choose starting tickets, only `keepTickets` gets here.
 */
export type ActionHandler<T extends Action['type']> = (
  state: GameState,
  player: number,
  action: Extract<Action, { type: T }>,
) => ApplyResult;

/** An illegal Action. Add new codes to RuleErrorCode in types.ts. */
export function fail(code: RuleErrorCode, message: string): ApplyResult {
  return { ok: false, error: { code, message } };
}

export function notBuiltYet(what: string, issue: number): ApplyResult {
  return fail('notBuiltYet', `not built yet: ${what} (issue #${issue})`);
}
