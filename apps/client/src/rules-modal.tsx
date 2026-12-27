// The Rules card: every rule a Player needs, read in a minute. Opens over any
// screen. Its numbers come from the rules config, never from the text.
import { useLayoutEffect, useRef } from 'react';
import { DEFAULT_RULES, FIXED_RULES } from '@rallare/engine';
import { t } from './messages.js';
import { codeFromPath, tutorialPath } from './room-link.js';
import './rules-modal.css';

const RULES = DEFAULT_RULES;
const POINTS = Object.entries(RULES.routePoints).map(([length, points]) => ({ length: Number(length), points })).sort((a, b) => a.length - b.length);

export function RulesModal({ onClose }: { onClose: () => void }) {
  const card = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  // A modal dialog: the browser keeps the focus inside, whatever the page behind it does, and gives it back at the end.
  useLayoutEffect(() => {
    const dialog = card.current!;
    dialog.showModal();
    close.current?.focus();
    return () => dialog.close();
  }, []);

  const learning = location.pathname.startsWith('/tutorial');
  return (
    <dialog ref={card} className="rules-back" aria-modal="true" aria-label={t.rulesModalTitle} onClick={onClose} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <article className="rules-modal rules-sheet" onClick={(e) => e.stopPropagation()}>
        <h2>{t.rulesModalTitle}</h2>
        <p className="rules-goal">{t.rulesGoal}</p>

        <h3>{t.rulesTurn}</h3>
        <ul className="rules-turn">
          <li><CardsPicture /><strong>{t.rulesDraw}</strong><p>{t.rulesDrawText(FIXED_RULES.drawsPerTurn)}</p></li>
          <li><RoutePicture /><strong>{t.rulesClaim}</strong><p>{t.rulesClaimText}</p></li>
          <li><TicketPicture /><strong>{t.rulesTickets}</strong><p>{t.rulesTicketsText(RULES.ticketDraw.draw, RULES.ticketDraw.keepAtLeast)}</p></li>
        </ul>

        <h3>{t.rulesPoints}</h3>
        <table className="points-table rules-points">
          <tbody>
            <tr><th>{t.rulesPointsLength}</th>{POINTS.map((r) => <td key={r.length}><span aria-hidden="true">{Array.from({ length: r.length }, (_, i) => <i key={i} />)}</span>{r.length}</td>)}</tr>
            <tr><th>{t.rulesPointsScore}</th>{POINTS.map((r) => <td key={r.length}><strong>{r.points}</strong></td>)}</tr>
          </tbody>
        </table>

        <div className="rules-more">
          <section><h3>{t.rulesEnd}</h3><ul>{t.rulesEndItems(RULES.finalRoundAt, RULES.longestLineBonus).map((x) => <li key={x}>{x}</li>)}</ul></section>
          <section><h3>{t.rulesGood}</h3><ul>{t.rulesGoodItems(RULES.trainPieces, FIXED_RULES.playersForBothDoubleRoutes, RULES.marketWildLimit).map((x) => <li key={x}>{x}</li>)}</ul></section>
        </div>

        <footer>
          {learning ? null : <a href={tutorialPath(codeFromPath(location.pathname))} target={location.pathname === '/' ? undefined : '_blank'} rel="noopener">{t.learnLink}</a>}
          <button ref={close} type="button" className="clay-button" onClick={onClose}>{t.rulesClose}</button>
        </footer>
      </article>
    </dialog>
  );
}

function CardsPicture() {
  return (
    <svg viewBox="0 0 96 56" aria-hidden="true">
      <rect x="22" y="8" width="30" height="42" rx="6" fill="#3a6fc4" stroke="#fffaf0" strokeWidth="3" transform="rotate(-10 37 29)" />
      <rect x="44" y="7" width="30" height="42" rx="6" fill="#d5533a" stroke="#fffaf0" strokeWidth="3" transform="rotate(8 59 28)" />
      <circle cx="59" cy="28" r="7" fill="#fff" transform="rotate(8 59 28)" />
    </svg>
  );
}

function RoutePicture() {
  return (
    <svg viewBox="0 0 96 56" aria-hidden="true">
      <path d="M8 38Q48 14 88 32" fill="none" stroke="#b9743f" strokeWidth="15" strokeDasharray="4 5" />
      <path d="M8 38Q48 14 88 32" fill="none" stroke="#e9dfca" strokeWidth="8" />
      <g fill="#0f9d9a" stroke="#0a6d6b" strokeWidth="2">
        <rect x="14" y="21" width="20" height="13" rx="4" transform="rotate(-21 24 27)" /><rect x="38" y="15" width="20" height="13" rx="4" transform="rotate(-3 48 21)" /><rect x="62" y="17" width="20" height="13" rx="4" transform="rotate(12 72 23)" />
      </g>
    </svg>
  );
}

function TicketPicture() {
  return (
    <svg viewBox="0 0 96 56" aria-hidden="true">
      <path d="M12 12h72v11a6 6 0 0 0 0 12v11H12V35a6 6 0 0 0 0-12z" fill="#f3c969" stroke="#b98d3c" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M32 29h32" stroke="#7a5320" strokeWidth="3" strokeDasharray="2 6" strokeLinecap="round" />
      <circle cx="28" cy="29" r="5" fill="#d5533a" /><circle cx="68" cy="29" r="5" fill="#d5533a" />
    </svg>
  );
}
