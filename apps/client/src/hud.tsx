// The screens around the 3D table: header, hand, Market, tickets, scores,
// log, claim panel, ticket choice, and end screen. Every word comes from the
// Message table.
import { forwardRef } from 'react';
import { CARD_COLORS, DEFAULT_RULES, type Action, type Card, type Hand, type RouteId, type TicketId } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import type { SeatState } from '../../hotseat/online/protocol.js';
import type { Payment } from '../../hotseat/src/payment.js';
import { waitingFor, type Mode } from './mode.js';
import { t } from './messages.js';
import type { TicketPath } from './ticket-path.js';

const MAP = US_MAP;
const CARDS: Card[] = [...CARD_COLORS, 'wild'];
const LOG_LINES = 12;

const cityName = (id: string) => MAP.cities.find((c) => c.id === id)?.name ?? id;
const ticketOf = (id: TicketId) => MAP.tickets.find((x) => x.id === id);
const routeOf = (id: RouteId) => MAP.routes.find((r) => r.id === id);
const routeName = (id: RouteId) => {
  const r = routeOf(id);
  return r ? t.routeName(cityName(r.a), cityName(r.b)) : id;
};
const nameOf = (s: SeatState, id: string) => s.seats.find((p) => p.id === id)?.name ?? id;

function Logo() {
  return (
    <svg width="38" height="35" viewBox="0 0 48 44" aria-hidden="true">
      <path fill="#ffd891" d="M4 9q0-3 3-3h14q3 0 3 3v4h-2v9h6v-7h7v7q7 1 7 9v3H6V13H4z" />
      <rect x="10" y="12" width="7" height="8" rx="2" fill="#a54a32" />
      <path d="M3 34h41" stroke="#fff1d0" strokeWidth="4" strokeLinecap="round" />
      {[10, 22, 35].map((x) => <circle key={x} cx={x} cy="37" r="4" fill="#3e4946" />)}
      <circle cx="31" cy="9" r="3" fill="#fff4df" />
      <circle cx="36" cy="4" r="2" fill="#fff4df" />
    </svg>
  );
}

export function Header({ s, mode, error, token }: { s: SeatState; mode: Mode; error: string | null; token: string }) {
  const v = s.view;
  const me = v.me;
  const waiting = mode === 'wait';
  return (
    <header className="top" data-panel="top">
      <div className="brand">
        <div className="logo"><Logo /></div>
        <div>
          <small>{t.look}</small>
          <h1>{t.game}</h1>
        </div>
      </div>
      <div className={`status ${waiting ? 'waiting' : 'yours'}`}>
        <div className="status-line">
          <span className="who"><span className="dot" style={{ background: me.color }} />{me.name}</span>
          {mode === 'ended' ? null : (
            <span className="pill" data-status>
              {waiting ? t.waitingFor(waitingFor(s)) : v.phase === 'choosingTickets' ? t.yourChoice : t.yourTurn}
            </span>
          )}
          {v.phase === 'finalRound' && v.finalTurnsLeft !== null ? <span className="pill final">{t.finalRound(v.finalTurnsLeft)}</span> : null}
        </div>
        <p className="instruction" data-instruction>{t.instruction[mode]}</p>
        {error ? <p className="alert" role="alert" data-error>{error}</p> : null}
      </div>
      <a className="fallback" href={`play?seat=${encodeURIComponent(token)}`}>{t.board2d}</a>
    </header>
  );
}

export function CardTile({ card, count, fresh, small }: { card: Card; count?: number; fresh?: number; small?: boolean }) {
  return (
    <span className={`clay-card ${card}${small ? ' small' : ''}`}>
      <span className="name">{t.cards[card]}</span>
      {count !== undefined ? <b className="count">{count}</b> : null}
      {fresh ? <i className="fresh" title={t.newCardsTitle}>{t.newCards(fresh)}</i> : null}
    </span>
  );
}

export function HandTray({ s, mode, handAtStart, send }: { s: SeatState; mode: Mode; handAtStart: Hand | null; send: (a: Action) => void }) {
  const v = s.view;
  const me = v.me;
  const live = mode === 'turn' || mode === 'second';
  const total = CARDS.reduce((n, c) => n + me.hand[c], 0);
  const deckOk = live && (s.legal?.deck ?? false);
  const canTickets = mode === 'turn' && (s.legal?.drawTickets ?? false);
  return (
    <footer className="tray" data-panel="tray">
      <section className="hand" aria-label={t.hand}>
        <h2>{t.hand} <span className="n">{total}</span> <span className="sub">{t.trainsLeft(me.trainPieces)}</span></h2>
        <div className="cards">
          {total === 0 ? <span className="hint">{t.handEmpty}</span> : null}
          {CARDS.filter((c) => me.hand[c] > 0).map((c) => {
            const fresh = me.hand[c] - (handAtStart?.[c] ?? me.hand[c]);
            return <span key={c} data-hand={c}><CardTile card={c} count={me.hand[c]} fresh={fresh > 0 ? fresh : 0} /></span>;
          })}
        </div>
      </section>
      <section className="market" aria-label={t.market}>
        <h2>{t.market} {mode === 'second' ? <span className="tag">{t.secondCard}</span> : null}</h2>
        <div className="cards">
          {v.market.map((c, i) => {
            const ok = live && (s.legal?.market[i] ?? false);
            return (
              <button key={`${i}-${c}`} className={`card-button ${c}${ok ? '' : ' not-allowed'}`} data-market={i} disabled={!live} title={t.takeCard(t.cards[c])} onClick={() => send({ type: 'drawMarket', index: i })}>
                <CardTile card={c} />
              </button>
            );
          })}
          <button className={`card-button deck${deckOk ? '' : ' not-allowed'}`} data-action="deck" disabled={!live} title={t.drawDeck} onClick={() => send({ type: 'drawDeck' })}>
            <span className="clay-card back"><span className="name">{t.deck}</span><b className="count">{v.deckSize}</b></span>
          </button>
        </div>
      </section>
      <section className="ticket-draw">
        <button className={`primary${canTickets ? '' : ' not-allowed'}`} data-action="draw-tickets" disabled={mode !== 'turn'} onClick={() => send({ type: 'drawTickets' })}>
          {t.drawTickets}
          <small>{t.ticketsLeft(v.ticketPileSize)}</small>
        </button>
      </section>
    </footer>
  );
}

export function Scoreboard({ s }: { s: SeatState }) {
  const v = s.view;
  const rows = s.seats.map((p) => {
    const mine = p.id === v.me.id;
    const o = v.opponents.find((q) => q.id === p.id);
    const facts = mine
      ? { score: v.me.routeScore, trains: v.me.trainPieces, cards: CARDS.reduce((n, c) => n + v.me.hand[c], 0), tickets: v.me.tickets.length }
      : { score: o?.routeScore ?? 0, trains: o?.trainPieces ?? 0, cards: o?.handSize ?? 0, tickets: o?.ticketCount ?? 0 };
    const turn = v.currentPlayer === p.id && v.phase !== 'choosingTickets' && v.phase !== 'ended';
    return (
      <tr key={p.id} className={`${turn ? 'turn' : ''}${mine ? ' mine' : ''}`} data-seat={p.id}>
        <td className="player">
          <div className="cell">
            <span className="dot" style={{ background: p.color }} />
            <span className="pname">{p.name}</span>
            <span className={`online${p.connected ? ' on' : ''}`} title={p.connected ? t.connected : t.notConnectedSeat} />
            {turn ? <span className="turn-mark" title={t.turnMark} aria-label={t.turnMark} /> : null}
          </div>
        </td>
        <td>{facts.score}</td><td>{facts.trains}</td><td>{facts.cards}</td><td>{facts.tickets}</td><td>{s.lines[p.id] ?? 0}</td>
      </tr>
    );
  });
  return (
    <section className="panel players">
      <table>
        <thead>
          <tr>
            <th>{t.colPlayer}</th>
            <th title={t.colPointsTitle}>{t.colPoints}</th>
            <th title={t.colTrainsTitle}>{t.colTrains}</th>
            <th title={t.colCardsTitle}>{t.colCards}</th>
            <th title={t.colTicketsTitle}>{t.colTickets}</th>
            <th title={t.colLineTitle}>{t.colLine}</th>
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
    </section>
  );
}

function TicketLine({ id }: { id: TicketId }) {
  const tk = ticketOf(id);
  if (!tk) return <span>{id}</span>;
  return (
    <>
      <span className="ticket-name">{t.ticketName(cityName(tk.a), cityName(tk.b))}</span>
      <span className="pts" title={t.ticketPoints(tk.points)}>{tk.points}</span>
    </>
  );
}

/** What the Ticket path says: connected, what is still needed, or no way left. */
export function PathLine({ path, trains }: { path: TicketPath; trains: number }) {
  if (path.kind === 'blocked') return <p className="path blocked" data-path="blocked">{t.pathBlocked}</p>;
  if (path.kind === 'connected') return <p className="path connected" data-path="connected">{t.pathConnected}</p>;
  return (
    <p className="path open" data-path="open" data-pieces={path.pieces}>
      {t.pathNeeds(path.needed.length, path.pieces)}
      {path.pieces > trains ? <> {t.pathShort(trains)}</> : null}
    </p>
  );
}

export function TicketPanel({ s, onFocus, pinned, onPin, path, focus }: {
  s: SeatState; onFocus: (id: TicketId | null) => void; pinned: TicketId | null; onPin: (id: TicketId) => void; path: TicketPath | null; focus: TicketId | null;
}) {
  const done = new Set(s.completed);
  const tickets = s.view.me.tickets;
  const active = focus ?? pinned;
  return (
    <section className="panel tickets">
      <h2>{t.tickets}</h2>
      <ul>
        {tickets.length === 0 ? <li className="hint">{t.ticketsNone}</li> : null}
        {tickets.map((id) => (
          <li
            key={id}
            data-ticket={id}
            className={[done.has(id) ? 'done' : '', id === pinned ? 'pinned' : ''].join(' ')}
            title={t.pinTicket}
            onMouseEnter={() => onFocus(id)}
            onMouseLeave={() => onFocus(null)}
            onClick={() => onPin(id)}
          >
            <div className="row">
              <span className="check" title={done.has(id) ? t.ticketDone : t.ticketOpen}>{done.has(id) ? '✓' : ''}</span>
              <TicketLine id={id} />
            </div>
            {id === active && path ? <PathLine path={path} trains={s.view.me.trainPieces} /> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function LogPanel({ s }: { s: SeatState }) {
  const colors = new Map(s.seats.map((p) => [p.id, p.color]));
  const lines = s.log.slice(-LOG_LINES).reverse();
  return (
    <section className="panel log">
      <h2>{t.log}</h2>
      <ul>
        {lines.length === 0 ? <li className="hint">{t.logEmpty}</li> : null}
        {lines.map((l, i) => (
          <li key={`${s.log.length - i}`}>
            <span className="dot" style={{ background: l.player ? colors.get(l.player) : 'transparent' }} />
            {l.text}
          </li>
        ))}
      </ul>
    </section>
  );
}

function PaymentChips({ p }: { p: Payment }) {
  return (
    <span className="pay">
      {p.color && p.colorCount > 0 ? <CardTile card={p.color} count={p.colorCount} small /> : null}
      {p.wild > 0 ? <CardTile card="wild" count={p.wild} small /> : null}
    </span>
  );
}

export function ClaimPanel({ s, route, choice, setChoice, onClaim, onCancel }: {
  s: SeatState; route: RouteId; choice: number; setChoice: (n: number) => void; onClaim: () => void; onCancel: () => void;
}) {
  const r = routeOf(route);
  const options = s.legal?.payments[route] ?? [];
  if (!r) return null;
  const points = DEFAULT_RULES.routePoints[r.length] ?? 0;
  return (
    <div className="panel claim" role="dialog" aria-label={t.claimTitle(routeName(route))}>
      <h2>{t.claimTitle(routeName(route))}</h2>
      <p>{t.routeFacts(r.length, r.color === 'grey' ? t.greyRoute : t.routeColors[r.color], points)}</p>
      <p className="label">{t.payWith}</p>
      <div className="pay-options">
        {options.map((o, i) => (
          <label key={i} className={`pay-option${i === choice ? ' chosen' : ''}`}>
            <input type="radio" name="pay" data-choice={i} checked={i === choice} onChange={() => setChoice(i)} />
            <PaymentChips p={o} />
          </label>
        ))}
      </div>
      <div className="buttons">
        <button className="primary" data-action="claim" onClick={onClaim}>{t.claim}</button>
        <button className="ghost" data-action="cancel" onClick={onCancel}>{t.cancel}</button>
      </div>
    </div>
  );
}

export function TicketChoice({ s, keep, toggle, onFocus, onKeep, focus, path }: {
  s: SeatState; keep: ReadonlySet<TicketId>; toggle: (id: TicketId, on: boolean) => void; onFocus: (id: TicketId | null) => void; onKeep: () => void;
  focus: TicketId | null; path: TicketPath | null;
}) {
  const me = s.view.me;
  const starting = s.view.phase === 'choosingTickets';
  return (
    <div className="panel choose" role="dialog" aria-label={starting ? t.startingTickets : t.newTickets}>
      <h2>{starting ? t.startingTickets : t.newTickets}</h2>
      <div className="ticket-cards">
        {me.pendingTickets.map((id) => (
          <label key={id} className={`ticket-card${keep.has(id) ? ' kept' : ''}`} data-ticket={id} onMouseEnter={() => onFocus(id)} onMouseLeave={() => onFocus(null)}>
            <input type="checkbox" data-keep={id} checked={keep.has(id)} onChange={(e) => toggle(id, e.target.checked)} />
            <span className="ticket-body">
              <span className="row"><TicketLine id={id} /></span>
              {id === focus && path ? <PathLine path={path} trains={me.trainPieces} /> : null}
            </span>
          </label>
        ))}
      </div>
      <p className="hint">{t.keepAtLeast(s.keepAtLeast)}</p>
      <button className="primary" data-action="keep" onClick={onKeep}>{t.keep(keep.size)}</button>
    </div>
  );
}

export function EndScreen({ s, onHide }: { s: SeatState; onHide: () => void }) {
  const scores = (s.final ?? []).slice().sort((a, b) => a.rank - b.rank);
  const winners = scores.filter((x) => x.rank === 1).map((x) => nameOf(s, x.player));
  return (
    <div className="end" role="dialog" aria-label={t.tabEnded}>
      <div className="panel end-card">
        <h1>{winners.length > 1 ? t.sharedWin(winners) : t.winner(winners[0] ?? '')}</h1>
        <p className="facts">{t.endFacts(s.turns, s.seed)}</p>
        <table className="scores">
          <thead>
            <tr><th>{t.colRank}</th><th>{t.colPlayer}</th><th>{t.colRoutes}</th><th>{t.colTicketPoints}</th><th>{t.colLongest}</th><th>{t.colTotal}</th></tr>
          </thead>
          <tbody>
            {scores.map((x) => {
              const p = s.seats.find((q) => q.id === x.player);
              return (
                <tr key={x.player} data-rank={x.rank} className={x.rank === 1 ? 'first' : ''}>
                  <td className="rank">{x.rank}</td>
                  <td className="player"><span className="dot" style={{ background: p?.color }} />{p?.name}</td>
                  <td>{x.routePoints}</td>
                  <td>
                    {x.ticketPoints > 0 ? `+${x.ticketPoints}` : x.ticketPoints}
                    <ul className="ticket-results">
                      {x.ticketsCompleted.map((id) => <li key={id} className="done">✓ <TicketLine id={id} /></li>)}
                      {x.ticketsFailed.map((id) => <li key={id} className="failed">✗ <TicketLine id={id} /></li>)}
                    </ul>
                  </td>
                  <td>{x.longestLine}{x.longestLineBonus ? <strong> +{x.longestLineBonus}</strong> : null}</td>
                  <td className="total">{x.total}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <button className="ghost" onClick={onHide}>{t.showBoard}</button>
      </div>
    </div>
  );
}

export const Tooltip = forwardRef<HTMLDivElement, { route: RouteId | null; s: SeatState; lit: ReadonlySet<RouteId> }>(function Tooltip({ route, s, lit }, ref) {
  const r = route ? routeOf(route) : undefined;
  const holder = route ? s.view.claims[route] : undefined;
  const why = route ? s.legal?.why[route] : undefined;
  const line = !r ? '' : holder ? t.claimedBy(nameOf(s, holder)) : lit.has(r.id) ? t.canClaim : why ? t.ruleErrors[why] : '';
  return (
    <div className="tooltip" ref={ref} hidden={!r} data-tooltip>
      {r ? (
        <>
          <b>{routeName(r.id)}</b>
          <span>{t.routeFacts(r.length, r.color === 'grey' ? t.greyRoute : t.routeColors[r.color], DEFAULT_RULES.routePoints[r.length] ?? 0)}</span>
          {line ? <span className={lit.has(r.id) ? 'ok' : 'why'}>{line}</span> : null}
        </>
      ) : null}
    </div>
  );
});
