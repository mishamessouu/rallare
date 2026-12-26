// What the Seat page is doing now, from the state the server sent.
import type { RouteId } from '@rallare/engine';
import type { SeatState } from '../../hotseat/online/protocol.js';
import { t } from './messages.js';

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
