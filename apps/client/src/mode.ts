// What the table is doing now, from the state the server sent.
import type { Route, RouteId, RuleErrorCode } from '@rallare/engine';
import type { SeatState } from './table-state.js';
import { t } from './messages.js';
import { closedWhy } from './ticket-path.js';

export type Mode = 'tickets' | 'turn' | 'second' | 'claim' | 'wait' | 'ended';

export function modeOf(s: SeatState, selected: RouteId | null): Mode {
  if (s.view.phase === 'ended') return 'ended';
  if (s.view.me.pendingTickets.length > 0) return 'tickets';
  if (!s.legal) return 'wait';
  if (s.secondDraw) return 'second';
  if (selected) return 'claim';
  return 'turn';
}

/** Who this Player waits for: the Player whose Turn it is, or everybody still choosing starting tickets. */
export function waitingFor(s: SeatState): string {
  if (s.view.phase === 'choosingTickets') {
    const names = s.view.opponents.filter((o) => o.pendingTicketCount > 0).map((o) => o.name);
    return names.length > 0 ? t.and(names) : t.theOthers;
  }
  return s.seats.find((p) => p.id === s.view.currentPlayer)?.name ?? '';
}

/** False once this Player has played their one Turn of the Final round. The Turns go in seat order. */
export function playsAgain(s: SeatState): boolean {
  const { phase, finalTurnsLeft, currentPlayer } = s.view;
  if (phase !== 'finalRound' || finalTurnsLeft === null) return phase !== 'ended';
  const at = (id: string | null) => s.seats.findIndex((p) => p.id === id);
  return (at(s.you) - at(currentPlayer) + s.seats.length) % s.seats.length < finalTurnsLeft;
}

/** True while this Player can still Claim a Route, now or on a later Turn. After it a Plan makes no sense. */
export function claimsAgain(s: SeatState): boolean {
  // The first card of the last Turn is already taken.
  if (s.secondDraw && s.view.phase === 'finalRound') return false;
  return playsAgain(s);
}

/** Why this Player can never Claim this free Route any more, or null. A hint for the Plan; the server decides. */
export function whyNever(s: SeatState, route: Route): RuleErrorCode | null {
  return closedWhy(route, s.view.claims, s.you, s.seats.length)
    ?? (route.length > s.view.me.trainPieces ? 'notEnoughTrainPieces' : null);
}

/** The Player everybody waits for because their Connection is lost, or null. */
export function awayPlayer(s: SeatState): string | null {
  if (s.view.phase === 'ended') return null;
  const choosing = new Set(s.view.opponents.filter((o) => o.pendingTicketCount > 0).map((o) => o.id));
  const mayAct = (id: string) => (s.view.phase === 'choosingTickets' ? choosing.has(id) : id === s.view.currentPlayer);
  return s.seats.find((p) => !p.connected && p.id !== s.you && mayAct(p.id))?.name ?? null;
}
