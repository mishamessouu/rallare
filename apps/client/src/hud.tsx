// The table screens around the 3D Board: Player plates, your Turn and your
// plan, the Claim panel, Destination tickets, the log and the menu. The cards
// are in cards.tsx. Every word comes from the Message table.
import { memo, useEffect, useImperativeHandle, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { CARD_COLORS, DEFAULT_RULES, type Card, type Hand, type Route, type RouteColor, type RouteId, type TicketId } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import type { LogLine, SeatState } from './table-state.js';
import { howToDraw } from './board/how-to-draw.js';
import { VIEW_ORDER, VIEWS, type ViewId } from './board/views.js';
import { CardSymbol, drawnIn, handSize, TrainCard } from './cards.js';
import { once } from './double-click.js';
import { awayPlayer, claimsAgain, playsAgain, waitingFor, whyNever, type Mode } from './mode.js';
import { t } from './messages.js';
import { sound } from './sound.js';
import type { TicketPath } from './ticket-path.js';

const MAP = US_MAP;
const LOG_SHORT = 3;

const cityName = (id: string) => MAP.cities.find((c) => c.id === id)?.name ?? id;
const ticketOf = (id: TicketId) => MAP.tickets.find((x) => x.id === id);
export const routeOf = (id: RouteId) => MAP.routes.find((r) => r.id === id);
export const routeName = (id: RouteId) => {
  const r = routeOf(id);
  return r ? t.routeName(cityName(r.a), cityName(r.b)) : id;
};
const pointsFor = (r: Route) => DEFAULT_RULES.routePoints[r.length] ?? 0;
export const nameOf = (s: SeatState, id: string) => s.seats.find((p) => p.id === id)?.name ?? id;

/** What your hand has for a Route: the best colour, Wild cards counted. A hint only; the server decides. */
function haveFor(r: Route, hand: Hand): { card: Card; text: string } {
  const card = r.color === 'grey' ? CARD_COLORS.reduce((best, c) => (hand[c] > hand[best] ? c : best)) : r.color;
  const wild = Math.min(hand.wild, Math.max(0, r.length - hand[card]));
  const have = Math.min(r.length, hand[card] + wild);
  return { card, text: t.haveCards(have, r.length, t.cards[card], wild) };
}

const ICONS = {
  trains: 'M2 11V4h5v3h5a2 2 0 0 1 2 2v2zM4 14.2a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2M11.5 14.2a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2',
  cards: 'M3 4.5 9 3l2.6 9.4L5.6 14zM10.4 3.6l3 .9-1.6 6.4z',
  tickets: 'M1.5 4.5h13v2.3a1.5 1.5 0 0 0 0 2.9V12h-13V9.7a1.5 1.5 0 0 0 0-2.9z',
  line: 'M2.5 13.5a2 2 0 1 1 1.7-3l5-4.2a2 2 0 1 1 1 1.2l-5 4.2a2 2 0 0 1-2.7 1.8',
  star: 'M8 1.4 10 5.9l4.900.5-3.700 3.200 1.100 4.800L8 11.9l-4.3 2.500 1.100-4.800L1.100 6.4 6 5.9z',
  gear: 'M2 4.2h12M2 8h12M2 11.8h12',
};
function Icon({ name }: { name: keyof typeof ICONS }) {
  return <svg className={`icon i-${name}`} viewBox="0 0 16 16" aria-hidden="true"><path d={ICONS[name]} /></svg>;
}

/** The colour of a Route with its Colour symbol. A grey Route takes any colour and has none. */
function Swatch({ color }: { color: RouteColor }) {
  return <i className={`swatch ${color}`}>{color === 'grey' ? null : <CardSymbol card={color} />}</i>;
}

/** Closes an open list on Escape and on a click outside it. That Escape is for the list alone: an open Claim stays. */
function useDismiss(open: boolean, box: RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    window.addEventListener('pointerdown', away);
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointerdown', away); window.removeEventListener('keydown', key, true); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** A number that counts up to its new value. It writes to the node itself, so no frame renders React. */
function CountUp({ value }: { value: number }) {
  const node = useRef<HTMLSpanElement | null>(null);
  const shown = useRef(value);
  const [first] = useState(value);
  useEffect(() => {
    const from = shown.current;
    if (from === value) return;
    const start = performance.now();
    let frame = 0;
    const tick = () => {
      const part = Math.min(1, (performance.now() - start) / 550);
      const next = Math.round(from + (value - from) * (1 - (1 - part) ** 2));
      if (node.current && next !== shown.current) node.current.textContent = String(next);
      shown.current = next;
      if (part < 1) frame = requestAnimationFrame(tick);
    };
    tick();
    node.current?.parentElement?.animate([{ scale: 1 }, { scale: 1.35 }, { scale: 1 }], { duration: 500, easing: 'ease-out' });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span ref={node}>{first}</span>;
}

/** What a number means, for a person who hears the page. */
function Say({ words }: { words: string }) {
  return <span className="sr"> {words}. </span>;
}

/** One plate per Player, in seat order. The Player whose Turn it is glows. `showFinal` shows the Final scores and the winner. */
export const PlayerPlates = memo(function PlayerPlates({ s, showFinal }: { s: SeatState; showFinal: boolean }) {
  const v = s.view;
  const longest = Math.max(...s.seats.map((p) => s.lines[p.id] ?? 0));
  return (
    <ol className="riders" data-panel="top" aria-label={t.players}>
      {s.seats.map((p) => {
        const mine = p.id === v.me.id;
        const o = v.opponents.find((q) => q.id === p.id);
        const facts = mine
          ? { score: v.me.routeScore, trains: v.me.trainPieces, cards: handSize(v.me.hand), tickets: v.me.tickets.length }
          : { score: o?.routeScore ?? 0, trains: o?.trainPieces ?? 0, cards: o?.handSize ?? 0, tickets: o?.ticketCount ?? 0 };
        const final = showFinal ? s.final?.find((f) => f.player === p.id) : undefined;
        const won = final?.rank === 1;
        const turn = v.phase === 'choosingTickets'
          ? (mine ? v.me.pendingTickets.length : (o?.pendingTicketCount ?? 0)) > 0
          : v.phase !== 'ended' && v.currentPlayer === p.id;
        const line = s.lines[p.id] ?? 0;
        const leads = longest > 0 && line === longest;
        return (
          <li key={p.id} data-seat={p.id} className={`rider${turn ? ' turn' : ''}${won ? ' won' : ''}${p.connected ? '' : ' away'}`} style={{ ['--seat' as string]: p.color }}>
            <span className="token"><Icon name="trains" /></span>
            <span className="pname">{p.name}{turn ? <span className="sr"> {t.turnMark}</span> : null}{won ? <em>{t.plateWinner}</em> : null}</span>
            <b className="score" title={final ? t.colTotalTitle : t.colPointsTitle}><CountUp value={final?.total ?? facts.score} /><Say words={final ? t.colTotalTitle : t.colPointsTitle} /></b>
            <span className="facts">
              {p.connected ? null : <em className="gone">{t.away}</em>}
              <span title={t.colTrainsTitle} className={facts.trains <= 8 ? 'low' : ''}><Icon name="trains" />{facts.trains}<Say words={t.colTrainsTitle} /></span>
              <span title={t.colCardsTitle}><Icon name="cards" />{facts.cards}<Say words={t.colCardsTitle} /></span>
              <span title={t.colTicketsTitle}><Icon name="tickets" />{facts.tickets}<Say words={t.colTicketsTitle} /></span>
              <span title={leads ? t.lineHolder : t.colLineTitle} className={leads ? 'leads' : ''}><Icon name={leads ? 'star' : 'line'} />{line}<Say words={leads ? t.lineHolder : t.colLineTitle} /></span>
            </span>
          </li>
        );
      })}
    </ol>
  );
});

/** The one small menu: sound, music, view, rules, leave. */
export const TableMenu = memo(function TableMenu({ viewId, onSelectView, compactLabels, onToggleLabels, onOpenRules, exit }: {
  viewId: ViewId; onSelectView: (id: ViewId) => void; compactLabels: boolean; onToggleLabels: () => void; onOpenRules: () => void;
  /** Where "Leave the table" goes. */
  exit: string;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const { muted, music } = useSyncExternalStore(sound.subscribe, sound.snapshot);
  const board = useSyncExternalStore(howToDraw.subscribe, howToDraw.snapshot);
  useDismiss(open, box, () => setOpen(false));
  const toggle = (action: string, label: string, on: boolean, flip: () => void) => (
    <button type="button" role="switch" aria-checked={on} data-action={action} onClick={flip}>{label}<i className="switch" /></button>
  );
  return (
    <div className="menu" ref={box}>
      <button type="button" ref={button} className="menu-button" data-action="menu" aria-expanded={open} aria-label={t.menu} title={t.menu} onClick={() => setOpen(!open)}>
        <Icon name="gear" />
      </button>
      {open ? (
        <div className="menu-pop" data-panel="menu">
          {toggle('mute', t.soundName, !muted, () => sound.setMuted(!muted))}
          {toggle('music', t.musicName, music && !muted, () => { sound.setMusic(!music || muted); if (muted) sound.setMuted(false); })}
          {toggle('labels', t.bigLabels, !compactLabels, onToggleLabels)}
          {howToDraw.card() ? toggle('board-3d', t.board3d, board === '3d', () => howToDraw.show(board === '3d' ? 'photo' : '3d', true)) : null}
          <div className="menu-views" role="group" aria-label={t.viewsTitle}>
            {/* The Photo is always seen from the same side. */}
            {VIEW_ORDER.filter((id) => board === '3d' || id !== 'top').map((id) => (
              <button key={id} type="button" data-view={id} aria-pressed={viewId === id} title={t.viewTitle(t.views[id], VIEWS[id].key)} onClick={() => onSelectView(id)}>
                {t.shortViews[id]}
              </button>
            ))}
          </div>
          <button type="button" data-action="rules" onClick={() => { button.current?.focus(); setOpen(false); onOpenRules(); }}>{t.rulesButton}</button>
          <a href={exit} data-action="leave" title={t.leaveHint}>{t.leaveTable}</a>
        </div>
      ) : null}
    </div>
  );
});

/** One line: whose Turn it is and what you can do now. */
export const StatusLine = memo(function StatusLine({ s, mode, error, notice, lit, wanted, plan, onDropPlan, onPickRoute, onHoverRoute, onEndGame }: {
  s: SeatState; mode: Mode; error: string | null; notice: string | null; lit: ReadonlySet<RouteId>;
  /** The Routes that bring an open Destination ticket closer. */
  wanted: ReadonlySet<RouteId>;
  /** Ends a Game that waits too long for an away Player, once the server allows it. */
  onEndGame: (() => void) | null;
  plan: RouteId | null; onDropPlan: () => void; onPickRoute: (route: RouteId) => void; onHoverRoute: (route: RouteId | null) => void;
}) {
  const [list, setList] = useState(false);
  const picker = useRef<HTMLSpanElement | null>(null);
  useDismiss(list, picker, () => { setList(false); onHoverRoute(null); });
  const away = awayPlayer(s);
  const waiting = mode === 'wait';
  const lastTurn = s.view.phase === 'finalRound' && !waiting;
  const head = away ? t.waitingBack(away)
    : !waiting ? (lastTurn ? t.yourLastTurn : t.yourTurn)
      : s.view.phase === 'choosingTickets' ? t.waitingFor(waitingFor(s)) : t.theirTurn(waitingFor(s));
  const planned = plan ? routeOf(plan) : undefined;
  const claimable = useMemo(() => (mode === 'turn'
    ? [...lit].flatMap((id) => routeOf(id) ?? []).sort((a, b) => Number(wanted.has(b.id)) - Number(wanted.has(a.id)) || b.length - a.length || routeName(a.id).localeCompare(routeName(b.id)))
    : []), [mode, lit, wanted]);
  const forTickets = claimable.filter((r) => wanted.has(r.id)).length;
  const instruction = away ? t.waitingBackHint
    : waiting && s.view.phase === 'choosingTickets' ? ''
      : waiting && !playsAgain(s) ? t.lastTurnDone
        : lastTurn && mode === 'turn' ? t.lastTurn(claimable.length > 0)
          : t.instruction[mode];
  /** What to do now is more important than the plan for later. */
  const mustAct = mode === 'second' || lastTurn;
  useEffect(() => { if (mode !== 'turn') setList(false); }, [mode]);
  return (
    <div className={`status ${away ? 'gone' : waiting ? 'waiting' : 'yours'}`} data-panel="status" role="status">
      <b data-status>{head}</b>
      {error || notice
        ? <span className="alert" role="alert" data-error>{error ?? notice}</span>
        : planned && !mustAct
          ? null
          : <span data-instruction>{instruction}</span>}
      {planned && !error && !notice && !lastTurn
        ? (
          <span className="plan" data-plan={planned.id}>
            <CardSymbol card={haveFor(planned, s.view.me.hand).card} />
            <span>{t.planned(routeName(planned.id))}. {haveFor(planned, s.view.me.hand).text}</span>
            <button type="button" data-action="drop-plan" aria-label={t.planDrop} title={t.planDrop} onClick={onDropPlan}>×</button>
          </span>
        )
        : null}
      {away && s.canEnd && onEndGame ? <EndGameButton key={away} onEnd={onEndGame} /> : null}
      {s.view.phase === 'finalRound' && s.view.finalTurnsLeft !== null && !lastTurn ? <span className="pill final">{t.finalRound(s.view.finalTurnsLeft)}</span> : null}
      {claimable.length > 0 ? (
        <span className="picker" ref={picker}>
          <button type="button" className="pill" data-action="claimable-list" aria-expanded={list} onClick={() => setList(!list)}>
            {t.turnClaimCount(claimable.length)}
            {forTickets > 0 ? <span className="for-tickets" title={t.claimForTickets(forTickets)}><Icon name="tickets" />{forTickets}<span className="sr"> {t.claimForTickets(forTickets)}</span></span> : null}
          </button>
          {list ? (
            <ul className="claimable-pop" aria-label={t.claimableListTitle}>
              {claimable.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    data-route={r.id}
                    onMouseEnter={() => onHoverRoute(r.id)}
                    onMouseLeave={() => onHoverRoute(null)}
                    onFocus={() => onHoverRoute(r.id)}
                    onBlur={() => onHoverRoute(null)}
                    onClick={() => { setList(false); onHoverRoute(null); onPickRoute(r.id); }}
                  >
                    <Swatch color={r.color} />
                    <span>{routeName(r.id)}</span>
                    {wanted.has(r.id) ? <em title={t.claimForTicket}><Icon name="tickets" /><span className="sr">{t.claimForTicket}</span></em> : null}
                    <b>{t.claimPoints(pointsFor(r))}</b>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </span>
      ) : null}
    </div>
  );
});

/** Ends the Game for everybody, so it asks once more. */
function EndGameButton({ onEnd }: { onEnd: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <button type="button" className="pill" data-action="end-game" onClick={once(() => (sure ? onEnd() : setSure(true)))}>
      {sure ? t.endGameSure : t.endGame}
    </button>
  );
}

/** The Claim panel: what the Route costs and gives, the cards to pay, and one big button. */
export function ClaimPanel({ s, route, choice, error, setChoice, onClaim, onCancel }: {
  s: SeatState; route: RouteId; choice: number; error: string | null; setChoice: (n: number) => void; onClaim: () => void; onCancel: () => void;
}) {
  const panel = useRef<HTMLDivElement | null>(null);
  // Not the Claim button: the panel can open by itself, and a key meant for something else must not pay. Enter claims (App.tsx).
  useEffect(() => { panel.current?.focus({ preventScroll: true }); }, [route]);
  const r = routeOf(route);
  const options = s.legal?.payments[route] ?? [];
  if (!r) return null;
  return (
    <div ref={panel} tabIndex={-1} className="claim" data-panel="claim" role="dialog" aria-label={t.claimTitle(routeName(route))}>
      <div className="claim-what">
        <h2>{routeName(route)}</h2>
        {error
          ? <p className="alert" role="alert" data-error>{error}</p>
          : <p>{t.routeFacts(r.length, r.color === 'grey' ? t.greyRoute : t.routeColors[r.color], pointsFor(r))}</p>}
      </div>
      <div className={`pay-options${options.length > 4 ? ' many' : ''}`} role="radiogroup" aria-label={t.payWith}>
        {options.map((o, i) => (
          <label key={i} className={`pay-option${i === choice ? ' chosen' : ''}`}>
            <input type="radio" name="pay" data-choice={i} checked={i === choice} onChange={() => setChoice(i)} />
            {o.color && o.colorCount > 0 ? <TrainCard card={o.color} count={o.colorCount} /> : null}
            {o.wild > 0 ? <TrainCard card="wild" count={o.wild} /> : null}
          </label>
        ))}
      </div>
      <button type="button" className="primary claim-button" data-action="claim" onClick={onClaim}>
        {t.claim} <b>{t.claimPoints(pointsFor(r))}</b>
      </button>
      <button type="button" className="claim-close" data-action="cancel" aria-label={t.cancel} title={t.cancel} onClick={onCancel}>×</button>
    </div>
  );
}

/** The face of a Destination ticket: two Cities, and its points on the stub. */
function TicketFace({ id, done = false }: { id: TicketId; done?: boolean }) {
  const tk = ticketOf(id);
  if (!tk) return null;
  return (
    <>
      <span className="cities"><span>{cityName(tk.a)}</span><span>{cityName(tk.b)}</span></span>
      <span className="stub" title={done ? t.ticketDone : t.ticketPoints(tk.points)}>
        {tk.points}
        {done ? <i className="tick" aria-label={t.ticketDone}>✓</i> : null}
      </span>
    </>
  );
}

/** What the Ticket path says: connected, what is still needed and claimable now, or no way left. */
export function PathLine({ path, trains, lit }: { path: TicketPath; trains: number; lit?: ReadonlySet<RouteId> }) {
  if (path.kind === 'blocked') return <p className="path blocked" data-path="blocked">{t.pathBlocked}</p>;
  if (path.kind === 'connected') return <p className="path connected" data-path="connected">{t.pathConnected}</p>;
  const now = path.needed.filter((r) => lit?.has(r)).length;
  return (
    <p className={`path open${path.pieces > trains ? ' blocked' : ''}`} data-path="open" data-pieces={path.pieces}>
      {t.pathNeeds(path.needed.length, path.pieces)}
      {path.pieces > trains ? <> {t.pathShort(trains)}</> : now > 0 ? <> {t.pathNow(now)}</> : null}
    </p>
  );
}

/** Your Destination tickets, open ones first, and the pile to draw more from. */
export const TicketRail = memo(function TicketRail({ s, mode, lit, onFocus, pinned, onPin, path, focus, onDraw }: {
  s: SeatState; mode: Mode; lit: ReadonlySet<RouteId>; onFocus: (id: TicketId | null) => void; pinned: TicketId | null; onPin: (id: TicketId) => void;
  path: TicketPath | null; focus: TicketId | null; onDraw: () => void;
}) {
  const done = new Set(s.completed);
  const tickets = [...s.view.me.tickets].sort((a, b) => Number(done.has(a)) - Number(done.has(b)));
  const active = [focus, pinned].find((id) => id && tickets.includes(id));
  const canDraw = (mode === 'turn' || mode === 'claim') && (s.legal?.drawTickets ?? false);
  return (
    <section className="tickets" data-panel="tickets" aria-label={t.tickets}>
      {active && path ? <PathLine path={path} trains={s.view.me.trainPieces} lit={lit} /> : null}
      <ul>
        {tickets.map((id) => (
          <li key={id} data-ticket={id} className={`${done.has(id) ? 'done' : ''}${id === active ? ' active' : ''}`}>
            <button
              type="button"
              className="paper-ticket"
              aria-pressed={id === pinned}
              onMouseEnter={() => onFocus(id)}
              onMouseLeave={() => onFocus(null)}
              onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) onFocus(id); }}
              onBlur={() => onFocus(null)}
              onClick={() => onPin(id)}
            >
              <TicketFace id={id} done={done.has(id)} />
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className={`ticket-pile${canDraw ? ' ok' : ''}`} data-action="draw-tickets" disabled={!canDraw} onClick={once(onDraw)}>
        <span className="card ticket-back" /><span className="card ticket-back" />
        <span className="pile-text"><b>{t.drawTickets}</b><small>{t.ticketsLeft(s.view.ticketPileSize)}</small></span>
      </button>
    </section>
  );
});

/** Drawn Destination tickets: pick the ones you want to build. */
export function TicketChoice({ s, keep, error, toggle, onFocus, onKeep, focus, path }: {
  s: SeatState; error: string | null; keep: ReadonlySet<TicketId>; toggle: (id: TicketId, on: boolean) => void; onFocus: (id: TicketId | null) => void; onKeep: () => void;
  focus: TicketId | null; path: TicketPath | null;
}) {
  const me = s.view.me;
  const title = s.view.phase === 'choosingTickets' ? t.startingTickets : t.newTickets;
  const enough = keep.size >= s.keepAtLeast;
  return (
    <div className="choose" data-panel="choose" role="dialog" aria-label={title}>
      <h2><span data-status>{t.yourChoice}</span> <small>{t.keepAtLeast(s.keepAtLeast)}</small></h2>
      <div className="ticket-cards">
        {me.pendingTickets.map((id) => (
          <label key={id} className={`paper-ticket big${keep.has(id) ? ' kept' : ''}${id === focus ? ' active' : ''}`} data-ticket={id} onMouseEnter={() => onFocus(id)}>
            <input type="checkbox" data-keep={id} checked={keep.has(id)} onFocus={() => onFocus(id)} onChange={(e) => { sound.play('click'); toggle(id, e.target.checked); }} />
            <TicketFace id={id} />
          </label>
        ))}
      </div>
      <div className="choose-foot">
        {error ? <p className="alert" role="alert" data-error>{error}</p> : path ? <PathLine path={path} trains={me.trainPieces} /> : <span />}
        <button type="button" className="primary" data-action="keep" disabled={!enough} onClick={once(onKeep)}>
          {enough ? t.keep(keep.size) : t.keepNeedMore(s.keepAtLeast)}
        </button>
      </div>
    </div>
  );
}

/** The log with the two draws of one Turn on one line, so a short log covers more Turns. */
function joinDraws(s: SeatState): LogLine[] {
  const lines: LogLine[] = [];
  let first: ReturnType<typeof drawnIn> = null;
  for (const line of s.log) {
    const drawn = drawnIn(line, s);
    if (first && drawn && lines.at(-1)?.player === line.player) {
      const name = (card: typeof drawn) => (card === 'deck' ? null : t.cards[card]);
      lines[lines.length - 1] = { player: line.player, text: t.twoCards(nameOf(s, line.player ?? ''), name(first), name(drawn)) };
      first = null;
    } else {
      lines.push(line);
      first = drawn;
    }
  }
  return lines;
}

/** What happened: three quiet lines, or all of it after a click. */
export const LogLines = memo(function LogLines({ s }: { s: SeatState }) {
  const [all, setAll] = useState(false);
  if (s.log.length === 0) return null;
  const colors = new Map(s.seats.map((p) => [p.id, p.color]));
  const lines = all ? s.log : joinDraws(s).slice(-LOG_SHORT);
  return (
    <button type="button" className={`log${all ? ' all' : ''}`} data-panel="log" aria-expanded={all} title={all ? t.logLess : t.logMore} onClick={() => setAll(!all)}>
      {lines.map((l, i) => (
        <span key={i} className="log-line">
          <i className="dot" style={{ background: l.player ? colors.get(l.player) : 'transparent' }} /><span>{l.text}</span>
        </span>
      ))}
    </button>
  );
});

/** Shows what a Route costs beside the pointer, or nothing. */
export type PointAt = (route: RouteId | null, x: number, y: number) => void;

/** It keeps the Route to itself, so a pointer that moves over the Map renders this small box and not the whole table. */
export const Tooltip = memo(function Tooltip({ point, s, lit, mode }: { point: RefObject<PointAt | null>; s: SeatState; lit: ReadonlySet<RouteId>; mode: Mode }) {
  const [route, setRoute] = useState<RouteId | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  useImperativeHandle(point, () => (next, x, y) => {
    setRoute(next);
    if (!next || !box.current) return;
    // Keep it on screen: flip to the other side of the pointer near the edges.
    const left = x > window.innerWidth - 300 ? `calc(${Math.round(x - 14)}px - 100%)` : `${Math.round(x + 16)}px`;
    const top = y > window.innerHeight - 150 ? `calc(${Math.round(y - 12)}px - 100%)` : `${Math.round(y + 14)}px`;
    box.current.style.transform = `translate(${left}, ${top})`;
  }, []);
  const r = route ? routeOf(route) : undefined;
  const holder = route ? s.view.claims[route] : undefined;
  const never = r && !holder ? whyNever(s, r) : null;
  return (
    <div className="tooltip" ref={box} hidden={!r} data-tooltip>
      {r ? (
        <>
          <b>{routeName(r.id)}</b>
          {holder ? <span>{t.claimedBy(nameOf(s, holder))}</span> : (
            <>
              <span><Swatch color={r.color} />{t.routeFacts(r.length, r.color === 'grey' ? t.greyRoute : t.routeColors[r.color], pointsFor(r))}</span>
              {never ? <span className="why">{t.ruleErrors[never]}</span> : <span className="have">{haveFor(r, s.view.me.hand).text}</span>}
              {lit.has(r.id) ? <span className="ok">{t.canClaim}</span> : (mode === 'wait' || mode === 'second') && !never && claimsAgain(s) ? <span className="ok">{t.canPlan}</span> : null}
            </>
          )}
        </>
      ) : null}
    </div>
  );
});
