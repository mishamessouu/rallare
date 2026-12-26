// The moments of a Game that deserve attention: your Turn, a scored Claim, a
// finished Destination ticket, the Final round. It watches the table state,
// shows what changed since the last one, and plays the sound that goes with it.
import { useEffect, useRef, useState } from 'react';
import { US_MAP } from '@rallare/maps';
import { t } from './messages.js';
import { sound } from './sound.js';
import type { SeatState } from './table-state.js';

export function Moments({ s }: { s: SeatState }) {
  const before = useRef(s);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const old = before.current;
    before.current = s;
    if (old === s) return;
    if (s.legal !== null && old.legal === null && s.view.phase !== 'ended') sound.play('turn');
    const done = s.completed.find((id) => !old.completed.includes(id));
    const ticket = US_MAP.tickets.find((x) => x.id === done);
    if (ticket) {
      const city = (id: string) => US_MAP.cities.find((c) => c.id === id)?.name ?? id;
      sound.play('ticket');
      setToast(t.toastTicketDone(city(ticket.a), city(ticket.b), ticket.points));
    }
    if (s.view.phase === 'finalRound' && old.view.phase !== 'finalRound') {
      sound.play('final');
      setToast(t.toastFinalRound);
    }
  }, [s]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  return toast ? <div className="toast" role="status" data-toast>{toast}</div> : null;
}
