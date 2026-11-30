// The Seat page of the 3D Board. One Player on their own screen. It draws
// the state the server sends and sends Actions back; it decides no rule.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import type { CityId, Hand, PlayerId, RouteId, TicketId } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import type { SeatState } from '../../hotseat/online/protocol.js';
import { Board, type Rect, type TicketMark } from './board/Board.js';
import { buildWorld } from './board/world.js';
import { ClaimPanel, EndScreen, Header, HandTray, LogPanel, Scoreboard, TicketChoice, TicketPanel, Tooltip } from './hud.js';
import { t } from './messages.js';
import { modeOf, waitingFor } from './mode.js';
import { useSeat, type Seat, type SeatProblem } from './seat.js';
import { ticketPath } from './ticket-path.js';

const MAP = US_MAP;
const showStats = new URLSearchParams(location.search).has('stats');

export function App({ seat }: { seat: Seat }) {
  const snap = useSeat(seat);
  const s = snap.state;
  useEffect(() => {
    document.body.dataset.version = String(snap.version);
  }, [snap.version]);

  if (!snap.token) return <Notice title={t.noSeatTitle} text={t.noSeat} screen="none" />;
  if (!s) {
    return <Notice title={t.game} text={snap.attempts > 3 ? t.stillConnecting : t.connecting} screen="connecting" offline={!snap.online} />;
  }
  return <Table seat={seat} s={s} online={snap.online} problem={snap.problem} token={snap.token} />;
}

function Notice({ title, text, screen, offline }: { title: string; text: string; screen: string; offline?: boolean }) {
  useEffect(() => { document.body.dataset.screen = screen; }, [screen]);
  return (
    <div className="notice">
      <h1>{title}</h1>
      <p>{text}</p>
      {offline ? <span className="spinner" aria-hidden="true" /> : null}
    </div>
  );
}

function Table({ seat, s, online, problem, token }: { seat: Seat; s: SeatState; online: boolean; problem: SeatProblem | null; token: string }) {
  const world = useMemo(() => buildWorld(MAP), []);
  const [selected, setSelected] = useState<RouteId | null>(null);
  const [choice, setChoice] = useState(0);
  const [keep, setKeep] = useState<Set<TicketId>>(() => new Set(s.view.me.pendingTickets));
  const [focus, setFocus] = useState<TicketId | null>(null);
  const [pinned, setPinned] = useState<TicketId | null>(null);
  /** Routes the server once said are closed (a Double route shut by its twin). Closed stays closed. */
  const closed = useRef(new Set<RouteId>());
  const [hovered, setHovered] = useState<RouteId | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [showScores, setShowScores] = useState(true);
  const labels = useRef(new Map<CityId, HTMLElement>());
  const tooltip = useRef<HTMLDivElement | null>(null);
  const stats = useRef<HTMLElement | null>(null);
  const handAtStart = useRef<Hand | null>(null);
  const before = useRef<SeatState | null>(null);

  const me = s.view.me;
  const pendingKey = me.pendingTickets.join(',');
  useEffect(() => { setKeep(new Set(me.pendingTickets)); }, [pendingKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mark the Train cards that came in this Turn.
  const myTurn = s.legal !== null;
  if (before.current !== s) {
    if (!myTurn || before.current === null || before.current.legal === null) handAtStart.current = { ...me.hand };
    before.current = s;
  }

  // A selected Route that is no longer claimable closes the claim panel.
  const stillLegal = selected !== null && Boolean(s.legal?.payments[selected]);
  useEffect(() => {
    if (selected !== null && !stillLegal) { setSelected(null); setChoice(0); }
  }, [selected, stillLegal]);

  const mode = modeOf(s, stillLegal ? selected : null);
  useEffect(() => {
    document.body.dataset.screen = mode === 'ended' ? 'end' : 'table';
    const yours = mode === 'turn' || mode === 'second' || mode === 'claim' || mode === 'tickets';
    document.title = mode === 'ended' ? t.tab(t.tabEnded, t.game) : yours ? `● ${t.tab(t.tabYourTurn, t.game)}` : t.tab(t.tabWaiting(waitingFor(s)), t.game);
  }, [mode, s]);

  const lit = useMemo(() => new Set<RouteId>(mode === 'turn' || mode === 'claim' ? Object.keys(s.legal?.payments ?? {}) : []), [mode, s]);
  const colors = useMemo(() => Object.fromEntries(s.seats.map((p) => [p.id, p.color])) as Record<PlayerId, string>, [s.seats]);
  const ticketsShown = useMemo(() => [...me.tickets, ...me.pendingTickets], [me.tickets, me.pendingTickets]);
  const marks = useMemo<TicketMark[]>(() => {
    const cities = new Set<CityId>();
    for (const id of ticketsShown) {
      const tk = MAP.tickets.find((x) => x.id === id);
      if (tk) { cities.add(tk.a); cities.add(tk.b); }
    }
    return [...cities].map((city) => ({ city, color: me.color }));
  }, [ticketsShown, me.color]);

  for (const [route, why] of Object.entries(s.legal?.why ?? {})) if (why === 'doubleRouteClosed') closed.current.add(route);
  // The ticket the Player points at, or else the one they clicked: its way along the Tracks lights up.
  const shownTicket = focus ?? (pinned && me.tickets.includes(pinned) ? pinned : null);
  const path = useMemo(() => {
    const tk = shownTicket ? MAP.tickets.find((x) => x.id === shownTicket) : undefined;
    return tk ? ticketPath(MAP, s.view.claims, me.id, tk.a, tk.b, closed.current) : null;
  }, [shownTicket, s.view.claims, me.id]);
  const pathRoutes = useMemo(() => new Set<RouteId>(path && path.kind !== 'blocked' ? path.needed : []), [path]);
  const focusCities = useMemo(() => {
    const tk = shownTicket ? MAP.tickets.find((x) => x.id === shownTicket) : undefined;
    return new Set<CityId>(tk ? [tk.a, tk.b] : []);
  }, [shownTicket]);
  const ticketCities = useMemo(() => new Set(marks.map((m) => m.city)), [marks]);
  const doneCities = useMemo(() => {
    const done = new Set<CityId>();
    for (const id of s.completed) {
      const tk = MAP.tickets.find((x) => x.id === id);
      if (tk) { done.add(tk.a); done.add(tk.b); }
    }
    return done;
  }, [s.completed]);

  const freeRect = useCallback((): Rect => {
    const top = document.querySelector('[data-panel="top"]')?.getBoundingClientRect();
    const side = document.querySelector('[data-panel="side"]')?.getBoundingClientRect();
    const tray = document.querySelector('[data-panel="tray"]')?.getBoundingClientRect();
    return {
      left: 12,
      top: (top?.bottom ?? 0) + 4,
      right: (side?.left ?? window.innerWidth) - 12,
      bottom: (tray?.top ?? window.innerHeight) - 6,
    };
  }, []);

  const onRoute = useCallback((route: RouteId) => {
    if (mode !== 'turn' && mode !== 'claim') {
      seat.refuse(mode === 'wait' ? 'notYourTurn' : mode === 'second' ? 'drawInProgress' : mode === 'tickets' ? 'ticketsPending' : null);
      return;
    }
    if (s.legal?.payments[route]) {
      setSelected(route);
      setChoice(0);
      seat.refuse(null);
    } else if (s.view.claims[route]) {
      seat.refuse('routeAlreadyClaimed');
    } else {
      seat.refuse(s.legal?.why[route] ?? null);
    }
  }, [mode, s, seat]);

  const onHover = useCallback((route: RouteId | null, x: number, y: number) => {
    setHovered((old) => (old === route ? old : route));
    const el = tooltip.current;
    if (el) el.style.transform = `translate(${Math.round(x + 16)}px, ${Math.round(y + 14)}px)`;
  }, []);

  const claim = () => {
    const option = selected ? s.legal?.payments[selected]?.[choice] : undefined;
    if (selected && option) seat.send({ type: 'claimRoute', routeId: selected, cards: option.cards });
  };

  const error = problem ? (problem in t.ruleErrors ? t.ruleErrors[problem as keyof typeof t.ruleErrors] : problem === 'notConnected' ? t.notConnected : problem === 'noSeat' ? t.noSeatError : t.badMessage) : null;

  return (
    <div className="table" data-mode={mode} data-me={s.you} style={{ ['--player' as string]: me.color }}>
      <div className="scene">
        <Canvas frameloop={showStats ? 'always' : 'demand'} shadows="percentage" orthographic dpr={[1, 1.6]} camera={{ position: [0, 51, 39], near: 0.1, far: 300 }} gl={{ antialias: true }}>
          <Board
            world={world}
            claims={s.view.claims}
            colors={colors}
            lit={lit}
            selected={stillLegal ? selected : null}
            path={pathRoutes}
            pathColor={me.color}
            marks={marks}
            labels={labels}
            freeRect={freeRect}
            resetKey={resetKey}
            stats={stats}
            statsText={t.stats}
            onRoute={onRoute}
            onHover={onHover}
          />
        </Canvas>
      </div>
      <div className="labels" aria-hidden="true">
        {MAP.cities.map((c) => (
          <span
            key={c.id}
            data-city={c.id}
            className={[ticketCities.has(c.id) ? 'ticket' : '', doneCities.has(c.id) ? 'done' : '', focusCities.has(c.id) ? 'hl' : ''].join(' ')}
            ref={(el) => { if (el) labels.current.set(c.id, el); else labels.current.delete(c.id); }}
          >
            {c.name}
          </span>
        ))}
      </div>
      <Tooltip ref={tooltip} route={hovered} s={s} lit={lit} />
      {!online ? <div className="offline" data-offline>{t.reconnecting}</div> : null}
      <Header s={s} mode={mode} error={error} token={token} />
      <aside className="side" data-panel="side">
        <Scoreboard s={s} />
        {mode === 'claim' && selected ? (
          <ClaimPanel s={s} route={selected} choice={choice} setChoice={setChoice} onClaim={claim} onCancel={() => { setSelected(null); seat.refuse(null); }} />
        ) : null}
        {mode === 'tickets' ? (
          <TicketChoice
            s={s}
            keep={keep}
            toggle={(id, on) => setKeep((old) => { const next = new Set(old); if (on) next.add(id); else next.delete(id); return next; })}
            onFocus={setFocus}
            focus={focus}
            path={path}
            onKeep={() => seat.send({ type: 'keepTickets', ticketIds: [...keep] })}
          />
        ) : null}
        <TicketPanel s={s} onFocus={setFocus} focus={focus} pinned={pinned} onPin={(id) => setPinned((old) => (old === id ? null : id))} path={path} />
        <LogPanel s={s} />
      </aside>
      <HandTray s={s} mode={mode} handAtStart={handAtStart.current} send={(a) => seat.send(a)} />
      <div className="view-tools">
        <button className="ghost" onClick={() => setResetKey((k) => k + 1)}>{t.resetView}</button>
        {showStats ? <span className="stats" ref={stats} data-stats>…</span> : null}
      </div>
      {mode === 'ended' && showScores ? <EndScreen s={s} onHide={() => setShowScores(false)} /> : null}
      {mode === 'ended' && !showScores ? <button className="primary show-scores" onClick={() => setShowScores(true)}>{t.showScores}</button> : null}
    </div>
  );
}
