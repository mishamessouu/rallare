import type { RulesConfig } from './types.js';

/**
 * The version of the rules this engine plays. A Game record stores it, so a
 * replay can tell whether this engine still plays that Game the same way.
 * Raise it when a change makes an old Game record replay differently.
 */
export const RULES_VERSION = 1;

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
