// Cards that fly: from the Market or the Deck to your hand, or to the plate of
// the Player who drew. It compares each table state with the last one and
// moves plain DOM nodes with the Web Animations API. It never blocks a click.
import { useLayoutEffect, useRef } from 'react';
import type { Action, Card } from '@rallare/engine';
import type { SeatState } from './table-state.js';
import { CARDS } from './cards.js';
import { t } from './messages.js';
import { sound } from './sound.js';

const FLIGHT_MS = 430;
const GAP_MS = 130;

type Face = Card | 'back' | 'ticket';
/** Where a drawn card came from: a place in the Market, or the Deck. */
type Source = number | 'deck';

const find = (selector: string) => document.querySelector<HTMLElement>(selector);

/** The Market places that show another card than before. */
export function changedPlaces(before: readonly Card[], after: readonly Card[]): number[] {
  return after.flatMap((card, i) => (before[i] === card ? [] : [i]));
}

function sourceOf(old: SeatState, s: SeatState): Source {
  const changed = changedPlaces(old.view.market, s.view.market);
  if (changed.length > 0) return changed[0]!;
  // The new Market card can have the same colour as the taken one. Then only the log knows.
  const text = s.log.at(-1)?.text ?? '';
  const same = text.includes(t.market) ? old.view.market.findIndex((c) => text.includes(` ${t.cards[c]} `)) : -1;
  return same >= 0 ? same : 'deck';
}

export function Flights({ s, lastDraw }: { s: SeatState; lastDraw: React.RefObject<Action | null> }) {
  const layer = useRef<HTMLDivElement | null>(null);
  const before = useRef(s);

  useLayoutEffect(() => {
    const old = before.current;
    before.current = s;
    if (old === s || old.view.phase === 'choosingTickets') return;
    const still = document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const fly = (face: Face, from: Element | null, to: HTMLElement | null, { hidden = false, landing = false, delay = 0 } = {}) => {
      if (still || !from || !to || !layer.current) return;
      const a = from.getBoundingClientRect();
      const b = to.getBoundingClientRect();
      const node = document.createElement('span');
      node.className = `flight${hidden ? ' turning' : ''}`;
      node.style.width = `${a.width}px`;
      node.style.height = `${a.height}px`;
      for (const f of hidden && face !== 'back' ? [face, 'back'] : [face]) {
        const side = document.createElement('span');
        side.className = `card ${f}`;
        node.append(side);
      }
      layer.current.append(node);
      const dx = b.left + b.width / 2 - a.left - a.width / 2;
      const dy = b.top + b.height / 2 - a.top - a.height / 2;
      const size = landing ? b.width / a.width : 0.3;
      const at = (x: number, y: number, scale: number, turn: number) =>
        `translate(${a.left + x}px, ${a.top + y}px) scale(${scale}) rotateY(${turn}deg)`;
      const flip = hidden && face !== 'back' ? 180 : 0;
      node.animate([
        { transform: at(0, 0, 1, flip), opacity: 1 },
        { transform: at(dx * 0.45, dy * 0.45 - 46, 1.12, flip * 0.45), opacity: 1, offset: 0.45 },
        { transform: at(dx, dy, size, 0), opacity: landing ? 1 : 0.85 },
      ], { duration: FLIGHT_MS, delay, fill: 'both', easing: 'cubic-bezier(.3,.1,.25,1)' }).finished
        .finally(() => node.remove()).catch(() => {});
      // The real card in the hand waits until the flying one lands on it.
      if (landing) to.animate([{ opacity: 0 }, { opacity: 0 }], { duration: FLIGHT_MS + delay - 20 });
    };

    const placeOf = (from: Source) => (from === 'deck' ? find('[data-action="deck"] .card:last-of-type') : find(`[data-market="${from}"]`));

    // Your own draw.
    const gained = CARDS.filter((c) => s.view.me.hand[c] > old.view.me.hand[c]);
    if (gained.length === 1) {
      const card = gained[0]!;
      const drawn = lastDraw.current;
      const from: Source = drawn?.type === 'drawMarket' ? drawn.index : drawn?.type === 'drawDeck' ? 'deck' : sourceOf(old, s);
      fly(card, placeOf(from), find(`[data-hand="${card}"] .card:last-of-type`), { hidden: from === 'deck', landing: true });
      sound.play(card === 'wild' ? 'wild' : from === 'deck' ? 'deck' : 'card');
    }
    lastDraw.current = null;

    // What the others drew: a Market card is public, a Deck card stays face down.
    for (const o of s.view.opponents) {
      const was = old.view.opponents.find((q) => q.id === o.id);
      if (!was) continue;
      const plate = find(`[data-seat="${o.id}"]`);
      const cards = o.handSize - was.handSize;
      if (cards > 0 && cards <= 2) {
        const from = sourceOf(old, s);
        const face = from === 'deck' ? 'back' : (old.view.market[from] ?? 'back');
        fly(face, placeOf(from), plate);
        if (cards === 2) fly('back', placeOf('deck'), plate, { delay: GAP_MS });
        sound.play(from === 'deck' ? 'deck' : face === 'wild' ? 'wild' : 'card');
      }
      const tickets = Math.min(3, o.pendingTicketCount - was.pendingTicketCount);
      for (let i = 0; i < tickets; i++) fly('ticket', find('[data-action="draw-tickets"]'), plate, { delay: i * GAP_MS * 0.5 });
    }
  }, [s, lastDraw]);

  return <div className="flights" ref={layer} aria-hidden="true" />;
}
