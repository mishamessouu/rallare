import type { Action, ApplyResult, GameState, RuleErrorCode } from '../types.js';

/**
 * One Action's rule, inside the engine. Not part of the Rules interface:
 * callers and tests go through `apply` in game.ts.
 * `player` is an index into state.players. `apply` has already checked that
 * the Player exists, the Game has not ended, the Action has the right shape,
 * and it is that Player's Turn. While Players choose starting tickets, or
 * have pending tickets, only `keepTickets` gets here. After a first Train
 * card, only the two draws do.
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
