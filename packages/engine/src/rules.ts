import type { RulesConfig } from './types.js';

/**
 * The version of the rules this engine plays. A Game record stores it, so a
 * replay can tell whether this engine still plays that Game the same way.
 * Raise it when a change makes an old Game record replay differently, and
 * say in REPLAYABLE_RULES_VERSIONS which old records still replay.
 *
 * 1: the rules of docs/rules.md, with no "Nothing you can do" rule.
 * 2: adds "Nothing you can do": a Player who cannot act is skipped, and the
 *    Game ends when no Player can act.
 */
export const RULES_VERSION = 2;

/**
 * The rules versions whose Game records this engine replays to the same
 * Actions. A replay reader refuses any other version with a clear error.
 *
 * Version 1 replays here. Version 2 accepts every Action that version 1
 * accepted: the two differ only after a Turn that leaves the next Player with
 * no legal Action. Version 1 can record no Action after that point, so its
 * records end there; version 2 skips the Player or ends the Game. Version 1
 * records from the online stop-gap were already played under version 2, so
 * they replay exactly.
 */
export const REPLAYABLE_RULES_VERSIONS: readonly number[] = [1, 2];

/** The v1 numbers from docs/rules.md. Change both together. */
export const DEFAULT_RULES: RulesConfig = {
  trainPieces: 45,
  cardsPerColor: 12,
  wildCards: 14,
  startingHand: 4,
  marketSize: 5,
  marketWildLimit: 3,
  startingTickets: { draw: 3, keepAtLeast: 2 },
  ticketDraw: { draw: 3, keepAtLeast: 1 },
  finalRoundAt: 2,
  longestLineBonus: 10,
  routePoints: { 1: 1, 2: 2, 3: 4, 4: 7, 5: 10, 6: 15 },
};

/**
 * Rule numbers that are not tunable: they are part of what the game is.
 * Exported so that the Board can state them without typing them into text.
 */
export interface FixedRules {
  readonly drawsPerTurn: number;
  readonly minPlayers: number;
  readonly maxPlayers: number;
  readonly playersForBothDoubleRoutes: number;
}

export const FIXED_RULES: FixedRules = {
  /** Train cards one Turn may draw. */
  drawsPerTurn: 2,
  minPlayers: 2,
  maxPlayers: 4,
  /** With fewer Players than this, claiming one Route of a Double route closes the other. */
  playersForBothDoubleRoutes: 4,
};
