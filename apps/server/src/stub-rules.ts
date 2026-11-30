// A stand-in Game until the engine is complete (#2, #6, #10): each Player
// draws one Deck card per Turn until the Deck is empty. It is not the rules;
// it lets the server, its tests, and a client run now. Delete this file when
// the server passes the engine instead.

import type { GameState, Hand, PlayerId, RuleErrorCode, Card, GameMap } from '@rallare/engine';
import { CARD_COLORS, DEFAULT_RULES, RULES_VERSION } from '@rallare/engine';
import type { Rules } from './rules.js';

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
      rulesVersion: RULES_VERSION,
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
      events: [{ type: 'cardDrawn', player, card, from: 'deck' }, ...(ended ? [{ type: 'gameEnded' } as const] : [])],
    };
  },

  view(state, player) {
    const me = state.players.find((p) => p.id === player);
    if (!me) throw new Error(`No player ${player}.`);
    return {
      me,
      opponents: state.players
        .filter((p) => p.id !== player)
        .map((p) => ({
          id: p.id,
          name: p.name,
          color: p.color,
          trainPieces: p.trainPieces,
          handSize: handSize(p.hand),
          ticketCount: p.tickets.length,
          pendingTicketCount: p.pendingTickets.length,
          routeScore: p.routeScore,
        })),
      phase: state.phase,
      currentPlayer: state.players[state.current]?.id ?? player,
      market: state.market,
      deckSize: state.deck.length,
      ticketPileSize: state.ticketPile.length,
      claims: state.claims,
      finalTurnsLeft: state.finalTurnsLeft,
    };
  },

  /** A stub score: the number of cards in hand. Not the scoring rules. */
  score(state) {
    return state.players.map((p) => ({
      player: p.id,
      routePoints: 0,
      ticketsCompleted: [],
      ticketsFailed: [],
      ticketPoints: 0,
      longestLine: 0,
      longestLineBonus: 0,
      total: handSize(p.hand),
    }));
  },
};

function ruleError(code: RuleErrorCode, message: string): ReturnType<Rules['apply']> {
  return { ok: false, error: { code, message } };
}

function isTurnOf(state: GameState, player: PlayerId): boolean {
  return state.players[state.current]?.id === player;
}

function handSize(hand: Hand): number {
  return Object.values(hand).reduce((sum, n) => sum + n, 0);
}
