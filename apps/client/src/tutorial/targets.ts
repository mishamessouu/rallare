// Where on the screen a step wants the learner to look. It reads the page the
// way a person does: the table's own data-* attributes, and the Board's answer
// to where a Route is. A target that is not on screen gives null.
import type { TutorialStep } from './script.js';

export interface Target {
  /** Names the target, so the pointer glides along with one and jumps to another. */
  key: string;
  x: number;
  y: number;
  width: number;
  height: number;
  round: boolean;
}

/** The size of the ring around a Route. */
const ROUTE_RING = 74;

export function targetOf(step: TutorialStep, learner: string): Target | null {
  if (step.do.kind !== 'act') {
    if (step.highlight === 'tickets') return boxOf(`[data-ticket="${step.ticket}"]`);
    if (step.highlight === 'players') return boxOf(`[data-seat="${learner}"]`);
    if (step.highlight === 'ticketPile') return boxOf('[data-action="draw-tickets"]');
    return null;
  }
  const { action } = step.do;
  switch (action.type) {
    case 'drawDeck': return boxOf('[data-action="deck"]') ?? boxOf('[data-tab="play"]');
    case 'drawMarket': return boxOf(`[data-market="${action.index}"]`) ?? boxOf('[data-tab="play"]');
    case 'drawTickets': return boxOf('[data-action="draw-tickets"]');
    case 'claimRoute': return boxOf('[data-action="claim"]') ?? routeAt(action.routeId);
    case 'keepTickets': {
      // First the tickets that are ticked wrong, then the Keep button.
      for (const box of document.querySelectorAll<HTMLElement>('[data-keep]')) {
        const id = box.dataset.keep!;
        if (isTicked(box) !== action.ticketIds.includes(id)) return boxOf(`[data-ticket="${id}"]`) ?? boxOf(`[data-keep="${id}"]`);
      }
      return boxOf('[data-action="keep"]');
    }
  }
}

function isTicked(el: HTMLElement): boolean {
  if (el instanceof HTMLInputElement) return el.checked;
  return el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-pressed') === 'true';
}

function boxOf(selector: string): Target | null {
  for (const el of document.querySelectorAll(selector)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return { key: selector, x: r.x, y: r.y, width: r.width, height: r.height, round: false };
  }
  return null;
}

function routeAt(route: string): Target | null {
  const at = window.__board?.where(route);
  if (!at) return null;
  return { key: route, x: at.x - ROUTE_RING / 2, y: at.y - ROUTE_RING / 2, width: ROUTE_RING, height: ROUTE_RING, round: true };
}
