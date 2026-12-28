// The Rules interface, its types, and the rules numbers and versions. Nothing else is exported.
export { setup, apply, view, legalActions, score } from './game.js';
export * from './types.js';
export type { FixedRules } from './rules.js';
export { DEFAULT_RULES, FIXED_RULES, REPLAYABLE_RULES_VERSIONS, RULES_VERSION } from './rules.js';
