// Calls a Player back from another browser tab: while it is their Turn and
// this tab is hidden, the title blinks and the favicon wears a badge.
import { useEffect } from 'react';
import { t } from './messages.js';
import type { SeatState } from './table-state.js';

const BADGE = 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="9" fill="#b34b35"/><circle cx="16" cy="16" r="9.5" fill="#ffd838" stroke="#fff6df" stroke-width="3"/></svg>',
);

export function useTurnSignal(s: SeatState): void {
  const needed = s.view.phase !== 'ended' && (s.legal !== null || s.view.me.pendingTickets.length > 0);
  useEffect(() => {
    if (!needed) return;
    let stop: (() => void) | null = null;
    const update = () => {
      if (document.hidden && !stop) stop = startSignal();
      else if (!document.hidden && stop) { stop(); stop = null; }
    };
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      stop?.();
    };
  }, [needed]);
}

function startSignal(): () => void {
  const titles = [t.momentTurnTitle, t.momentTurnTitleAlt(t.game)];
  // The page may set its own title meanwhile: remember the newest one to put back.
  let own = document.title;
  let i = 0;
  const blink = () => {
    if (!titles.includes(document.title)) own = document.title;
    document.title = titles[i++ % titles.length]!;
  };
  blink();
  const timer = setInterval(blink, 1000);

  const icons = [...document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')];
  const badge = document.createElement('link');
  badge.rel = 'icon';
  badge.href = BADGE;
  for (const icon of icons) icon.remove();
  document.head.append(badge);

  return () => {
    clearInterval(timer);
    if (titles.includes(document.title)) document.title = own;
    badge.remove();
    document.head.append(...icons);
  };
}
