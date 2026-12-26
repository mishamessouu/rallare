// The Train cards on screen: one card, your fanned hand, and the Market with
// the Deck. The pictures are in public/cards; the plain Card colour shows
// until a picture has loaded.
import { memo, type CSSProperties, type MouseEvent } from 'react';
import { CARD_COLORS, type Card, type Hand } from '@rallare/engine';
import type { LogLine, Payment, SeatState } from './table-state.js';
import type { Mode } from './mode.js';
import { t } from './messages.js';
import { LOG } from './words.js';

export const CARDS: Card[] = [...CARD_COLORS, 'wild'];
export const handSize = (hand: Hand) => CARDS.reduce((n, c) => n + hand[c], 0);

/** What a log line says a Player drew: a Market card, the Deck, or null for any other line. */
export function drawnIn(line: LogLine | undefined, s: SeatState): Card | 'deck' | null {
  const who = s.seats.find((p) => p.id === line?.player)?.name;
  if (!line || who === undefined) return null;
  return line.text === LOG.deckCard(who) ? 'deck' : CARDS.find((c) => line.text === LOG.marketCard(who, c)) ?? null;
}

const DOUBLE_CLICK_MS = 400;
let clickedAt = -Infinity;
/** A click handler that ignores the second half of a double click, so nobody spends a draw they did not choose. */
export const once = (act: () => void) => (e: MouseEvent) => {
  if (e.detail > 1 && e.timeStamp - clickedAt < DOUBLE_CLICK_MS) return;
  clickedAt = e.timeStamp;
  act();
};

/** Distinct Colour symbol per Card colour so colour alone never carries meaning (pillar 3, #16). */
export function CardSymbol({ card }: { card: Card }) {
  return (
    <svg className="card-sym" viewBox="0 0 20 20" width="16" height="16" fill="currentColor" aria-hidden="true">
      {card === 'red' ? <circle cx="10" cy="10" r="6.5" /> : null}
      {card === 'orange' ? <polygon points="10,2.5 17.5,10 10,17.5 2.5,10" /> : null}
      {card === 'yellow' ? <polygon points="10,3 17.5,16.5 2.5,16.5" /> : null}
      {card === 'green' ? <rect x="3.8" y="3.8" width="12.4" height="12.4" rx="1.5" /> : null}
      {card === 'blue' ? <path d="M10 2 C14 8 16.5 10.6 16.5 13 A6.5 6 0 0 1 3.5 13 C3.5 10.6 6 8 10 2 Z" /> : null}
      {card === 'purple' ? <polygon points="10,2.5 16.5,6.2 16.5,13.8 10,17.5 3.5,13.8 3.5,6.2" /> : null}
      {card === 'black' ? <path d="M7 3h6v4h4v6h-4v4H7v-4H3V7h4z" /> : null}
      {card === 'white' ? <circle cx="10" cy="10" r="5.5" fill="none" stroke="currentColor" strokeWidth="3.2" /> : null}
      {card === 'wild' ? <polygon points="10,1.8 12.5,7.1 18.3,7.8 14,11.8 15.1,17.6 10,14.7 4.9,17.6 6,11.8 1.7,7.8 7.5,7.1" /> : null}
    </svg>
  );
}

/** One Train card, face up. The corner shows the Colour symbol, and a count when it stands for several. */
export const TrainCard = memo(function TrainCard({ card, count, className = '', style }: {
  card: Card; count?: number | undefined; className?: string; style?: CSSProperties;
}) {
  return (
    <span className={`card ${card} ${className}`} style={style}>
      <span className="corner">
        {count !== undefined ? <b>{count}</b> : null}
        <CardSymbol card={card} />
      </span>
    </span>
  );
});

/** How far apart cards lie in the fan, in card widths. */
const IN_GROUP = 0.17;
const NEXT_GROUP = 0.6;

/** Your hand: a fan at the bottom of the screen, grouped by colour. The cards of `paying` stand up. */
export function HandFan({ hand, width, cardWidth, paying }: { hand: Hand; width: number; cardWidth: number; paying: Payment | null }) {
  const groups = CARDS.filter((c) => hand[c] > 0);
  const total = handSize(hand);
  const cards: { card: Card; i: number; last: boolean; x: number }[] = [];
  let x = 0;
  for (const card of groups) {
    for (let i = 0; i < hand[card]; i++) {
      const last = i === hand[card] - 1;
      cards.push({ card, i, last, x });
      x += last ? NEXT_GROUP : IN_GROUP;
    }
  }
  const span = cards.at(-1)?.x ?? 0;
  const squeeze = span > 0 ? Math.min(1, (width / cardWidth - 1) / span) : 1;
  const lean = Math.min(9, 2 + total * 0.6);
  return (
    <section className="hand" data-panel="tray" aria-label={t.hand}>
      {total === 0 ? <p className="hand-empty">{t.handEmpty}</p> : null}
      {groups.map((group) => {
        const pay = group === 'wild' ? (paying?.wild ?? 0) : paying?.color === group ? paying.colorCount : 0;
        return (
          <span key={group} className="hand-group" data-hand={group} data-count={hand[group]} role="img" aria-label={t.handGroup(hand[group], t.cards[group])}>
            {cards.filter((c) => c.card === group).map(({ i, last, x: at }) => {
              const side = span > 0 ? (at / span) * 2 - 1 : 0;
              return (
                <TrainCard
                  key={i}
                  card={group}
                  count={last ? hand[group] : undefined}
                  className={paying ? (i >= hand[group] - pay ? 'paid' : 'kept') : ''}
                  style={{
                    ['--x' as string]: `${(at - span / 2) * squeeze * cardWidth}px`,
                    ['--drop' as string]: `${side * side * cardWidth * 0.14}px`,
                    ['--lean' as string]: `${side * lean}deg`,
                  }}
                />
              );
            })}
          </span>
        );
      })}
    </section>
  );
}

/** The five Market cards and the Deck. `fresh[i]` counts how often place `i` got a new card, so each new one flips in. */
export function MarketPanel({ s, mode, fresh, onMarket, onDeck }: {
  s: SeatState; mode: Mode; fresh: readonly number[]; onMarket: (index: number) => void; onDeck: () => void;
}) {
  const live = mode === 'turn' || mode === 'second' || mode === 'claim';
  const deckOk = live && (s.legal?.deck ?? false);
  const layers = Math.min(5, Math.ceil(s.view.deckSize / 18));
  return (
    <section className={`market${live ? ' live' : ''}`} data-panel="market" aria-label={t.market}>
      {s.view.market.map((card, i) => {
        const ok = live && (s.legal?.market[i] ?? false);
        const wild = card === 'wild';
        const words = wild ? (mode === 'second' ? t.wildBlockedSecond : t.takeWildTurn) : t.takeCard(t.cards[card]);
        return (
          <button
            key={i}
            type="button"
            className={`place ${card}${ok ? ' ok' : live ? ' not-allowed' : ''}`}
            data-market={i}
            disabled={!live}
            title={words}
            aria-label={words}
            onClick={once(() => onMarket(i))}
          >
            <TrainCard key={fresh[i] ?? 0} card={card} className={fresh[i] ? 'flip-in' : ''} />
            {wild && ok ? <span className="ribbon">{t.wildWholeDraw}</span> : null}
          </button>
        );
      })}
      <button
        type="button"
        className={`place deck${deckOk ? ' ok' : live ? ' not-allowed' : ''}`}
        data-action="deck"
        disabled={!live}
        title={t.drawDeck}
        aria-label={`${t.drawDeck} (${t.deckCount(s.view.deckSize)})`}
        onClick={once(onDeck)}
      >
        {Array.from({ length: Math.max(1, layers) }, (_, i) => <span key={i} className="card back" style={{ ['--layer' as string]: i }} />)}
        <small className="deck-count"><b>{s.view.deckSize}</b> {t.deck}</small>
      </button>
    </section>
  );
}
