// A stub Game until the engine's legalActions (#10) and score (#6)
// exist: each Player draws one Deck card per Turn until the Deck is empty.
// It is not the rules; it lets the server, its tests, and a client run now.
// The Player view is the engine's real `view`. The stub keeps its own
// setup, because the real setup starts with the Destination ticket choice,
// which this stub would have to copy rules to follow. Delete this file
// when the server passes the engine instead.

import type { GameState, Hand, PlayerId, RuleErrorCode, Card, GameMap } from '@rallare/engine';
import { CARD_COLORS, DEFAULT_RULES, view } from '@rallare/engine';
import type { Rules } from './rules.js';

/**
 * The rules version stamped on every stub Game, so its Game record never
 * claims Rules that could not replay it. Real records start at the engine's
 * RULES_VERSION once the server passes the engine (#10).
 */
export const STUB_RULES_VERSION = 0;

export const stubMap: GameMap = {
  id: 'stub',
  name: 'Stub',
  cities: [
    { id: 'a', name: 'A', lon: 0, lat: 0 },
    { id: 'b', name: 'B', lon: 1, lat: 0 },
  ],
  routes: [{ id: 'r1', a: 'a', b: 'b', length: 1, color: 'grey' }],
  tickets: [],
};

const STUB_DECK_SIZE = 12;

function emptyHand(): Hand {
  const hand = { wild: 0 } as Hand;
  for (const color of CARD_COLORS) hand[color] = 0;
  return hand;
}

export const stubRules: Rules = {
  setup(config) {
    const cards: Card[] = [...CARD_COLORS, 'wild'];
    const start = Number.isFinite(config.seed) ? Math.abs(Math.trunc(config.seed)) : 0;
    const deck = Array.from({ length: STUB_DECK_SIZE }, (_, i) => cards[(start + i) % cards.length] as Card);
    return {
      rulesVersion: STUB_RULES_VERSION,
      map: config.map,
      rules: { ...DEFAULT_RULES, ...config.rules },
      rng: config.seed,
      phase: 'playing',
      players: config.seats.map((seat) => ({
        id: seat.id,
        name: seat.name,
        color: seat.color,
        trainPieces: DEFAULT_RULES.trainPieces,
        hand: emptyHand(),
        tickets: [],
        pendingTickets: [],
        routeScore: 0,
      })),
      current: 0,
      deck,
      discard: [],
      market: [],
      ticketPile: [],
      claims: {},
      drawsThisTurn: 0,
      finalTurnsLeft: null,
    };
  },

  legalActions(state, player) {
    if (state.phase === 'ended' || !isTurnOf(state, player)) return [];
    return [{ type: 'drawDeck' }];
  },

  apply(state, player, action) {
    if (!state.players.some((p) => p.id === player)) return ruleError('unknownPlayer', `no such Player: ${player}`);
    if (state.phase === 'ended') return ruleError('gameEnded', 'the Game has ended');
    if (!isTurnOf(state, player)) return ruleError('notYourTurn', 'not your Turn');
    // The stub has no rule for other Actions; notBuiltYet is the nearest Rule error code.
    if (action.type !== 'drawDeck') return ruleError('notBuiltYet', 'the stub Game only knows drawDeck');
    const [card, ...deck] = state.deck;
    // The Game ends when the Deck runs out, so an empty Deck means the Game has ended.
    if (!card) return ruleError('gameEnded', 'the Deck is empty');
    const players = state.players.map((p) => (p.id === player ? { ...p, hand: { ...p.hand, [card]: p.hand[card] + 1 } } : p));
    const ended = deck.length === 0;
    return {
      ok: true,
      state: { ...state, deck, players, current: (state.current + 1) % players.length, phase: ended ? 'ended' : 'playing' },
      // Like the engine: a Deck draw is hidden in the Game events; the drawer sees the card in their Player view.
      events: [{ type: 'cardDrawn', player, card: 'hidden', from: 'deck' }, ...(ended ? [{ type: 'gameEnded' } as const] : [])],
    };
  },

  view,

  /** A stub score: the number of Train cards in hand. Not the scoring rules. */
  score(state) {
    const scores = state.players.map((p) => ({
      player: p.id,
      routePoints: 0,
      ticketsCompleted: [],
      ticketsFailed: [],
      ticketPoints: 0,
      longestLine: 0,
      longestLineBonus: 0,
      total: Object.values(p.hand).reduce((sum, n) => sum + n, 0),
    }));
    return scores.map((score) => ({
      ...score,
      rank: 1 + scores.filter((other) => other.total > score.total).length,
    }));
  },
};

function ruleError(code: RuleErrorCode, message: string): ReturnType<Rules['apply']> {
  return { ok: false, error: { code, message } };
}

function isTurnOf(state: GameState, player: PlayerId): boolean {
  return state.players[state.current]?.id === player;
}
