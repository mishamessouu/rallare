// What one Player may see: the work behind `view` in game.ts.
// Implementation, not interface. Pillar 1: a Player view never holds another
// Player's hand or tickets, the Deck order, or the random generator state.
import { minimumKept } from './actions/tickets.js';
import { completedTickets, longestLineOf } from './score.js';
import type { GameState, OpponentView, PlayerId, PlayerView } from './types.js';

export function playerView(state: GameState, player: PlayerId): PlayerView {
  const me = state.players.find(p => p.id === player);
  if (!me) throw new Error(`no such Player: ${player}`);
  // Build every field by hand from public facts, so a new hidden field in
  // GameState never reaches a Player view by accident.
  const opponents: OpponentView[] = state.players
    .filter(p => p.id !== player)
    .map(p => ({
      id: p.id,
      name: p.name,
      color: p.color,
      trainPieces: p.trainPieces,
      handSize: Object.values(p.hand).reduce((sum, n) => sum + n, 0),
      ticketCount: p.tickets.length,
      pendingTicketCount: p.pendingTickets.length,
      routeScore: p.routeScore,
    }));
  return {
    me: {
      ...me,
      hand: { ...me.hand },
      tickets: me.tickets.slice(),
      pendingTickets: me.pendingTickets.slice(),
    },
    opponents,
    phase: state.phase,
    currentPlayer: state.players[state.current]?.id ?? '',
    market: state.market.slice(),
    deckSize: state.deck.length,
    ticketPileSize: state.ticketPile.length,
    claims: { ...state.claims },
    finalTurnsLeft: state.finalTurnsLeft,
    longestLines: Object.fromEntries(state.players.map(p => [p.id, longestLineOf(state, p.id)])),
    ticketsCompleted: completedTickets(state, player),
    keepAtLeast: minimumKept(state, me.pendingTickets),
    drawsThisTurn: state.drawsThisTurn,
  };
}
