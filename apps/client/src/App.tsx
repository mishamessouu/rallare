// The 3D Claytable Room page. One browser follows one Room from Join -> Lobby
// -> 3D Game table -> End screen -> Play again. It draws what the server sends
// and sends Lobby requests or Game Actions back; it decides no rule.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { ACESFilmicToneMapping } from 'three';
import type { CityId, Hand, PlayerId, RouteId, TicketId } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import type { SeatState } from '../../hotseat/online/protocol.js';
import { Board, type Rect, type TicketMark } from './board/Board.js';
import { viewByKey, type ViewId } from './board/views.js';
import { buildWorld } from './board/world.js';
import { ClaimPanel, EndScreen, Header, HandTray, LogPanel, MobileDock, Scoreboard, TicketChoice, TicketPanel, Tooltip, ViewBar, type MobileTab } from './hud.js';
import { GoneScreen, JoinScreen, LobbyScreen } from './lobby.js';
import { t } from './messages.js';
import { modeOf, waitingFor } from './mode.js';
import { useRoom, type RoomClient, type SeatProblem } from './room.js';
import { RulesModal } from './rules-modal.js';
import { loadMuted, playFinalChime, playTicketChime, playTurnChime, saveMuted } from './sound.js';
import { ticketPath } from './ticket-path.js';

const MAP = US_MAP;
const showStats = new URLSearchParams(location.search).has('stats');
const COMPACT_QUERY = '(max-width: 900px), (max-height: 540px)';

function useCompactLayout(): boolean {
  const [compact, setCompact] = useState(() => typeof window !== 'undefined' && window.matchMedia(COMPACT_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(COMPACT_QUERY);
    const update = () => setCompact(mq.matches);
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return compact;
}

export function App({ room }: { room: RoomClient }) {
  const snap = useRoom(room);
  const [rulesOpen, setRulesOpen] = useState(false);

  useEffect(() => {
    document.body.dataset.version = String(snap.version);
  }, [snap.version]);

  const modal = rulesOpen ? <RulesModal onClose={() => setRulesOpen(false)} /> : null;

  if (snap.gone) return <><GoneScreen reason={snap.gone} />{modal}</>;
  if (!snap.code) return <Notice title={t.noSeatTitle} text={t.noSeat} screen="none" />;

  if (snap.state) {
    return (
      <>
        <Table
          room={room}
          roomCode={snap.code}
          s={snap.state}
          online={snap.online}
          problem={snap.problem}
          lobbyReady={snap.lobby !== null}
          onOpenRules={() => setRulesOpen(true)}
        />
        {modal}
      </>
    );
  }

  if (snap.lobby) {
    if (snap.lobby.you === null) {
      return (
        <>
          <JoinScreen room={room} lobby={snap.lobby} error={snap.lobbyError} onOpenRules={() => setRulesOpen(true)} />
          {modal}
        </>
      );
    }
    return (
      <>
        <LobbyScreen room={room} lobby={snap.lobby} error={snap.lobbyError} onOpenRules={() => setRulesOpen(true)} />
        {modal}
      </>
    );
  }

  return (
    <Notice
      title={t.game}
      text={snap.attempts > 3 ? t.stillConnecting : t.connecting}
      screen="connecting"
      offline={!snap.online}
    />
  );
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

function Table({
  room,
  roomCode,
  s,
  online,
  problem,
  lobbyReady,
  onOpenRules,
}: {
  room: RoomClient;
  roomCode: string;
  s: SeatState;
  online: boolean;
  problem: SeatProblem | null;
  lobbyReady: boolean;
  onOpenRules: () => void;
}) {
  const world = useMemo(() => buildWorld(MAP), []);
  const compact = useCompactLayout();
  const [selected, setSelected] = useState<RouteId | null>(null);
  const [choice, setChoice] = useState(0);
  const [keep, setKeep] = useState<Set<TicketId>>(() => new Set(s.view.me.pendingTickets));
  const [focus, setFocus] = useState<TicketId | null>(null);
  const [pinned, setPinned] = useState<TicketId | null>(null);
  const [hovered, setHovered] = useState<RouteId | null>(null);
  const [hudHover, setHudHover] = useState<RouteId | null>(null);
  const [viewId, setViewId] = useState<ViewId>('full');
  const [resetKey, setResetKey] = useState(0);
  const [compactLabels, setCompactLabels] = useState(compact);
  useEffect(() => setCompactLabels(compact), [compact]);
  const [mobileTab, setMobileTab] = useState<MobileTab>('play');
  const [mobileCollapsed, setMobileCollapsed] = useState(false);
  const [showScores, setShowScores] = useState(true);
  const [muted, setMuted] = useState(() => loadMuted());
  const [toast, setToast] = useState<string | null>(null);

  /** Routes the server once said are closed (a Double route shut by its twin). Closed stays closed. */
  const closed = useRef(new Set<RouteId>());
  const labels = useRef(new Map<CityId, HTMLElement>());
  const tooltip = useRef<HTMLDivElement | null>(null);
  const stats = useRef<HTMLElement | null>(null);
  const handAtStart = useRef<Hand | null>(null);
  const before = useRef<SeatState | null>(null);
  const prevClaims = useRef<Record<RouteId, PlayerId>>(s.view.claims);
  const [lastClaim, setLastClaim] = useState<RouteId | null>(null);
  const prevCompleted = useRef<Set<TicketId>>(new Set(s.completed));
  const prevPhase = useRef(s.view.phase);
  const prevMyTurn = useRef(s.legal !== null);

  const me = s.view.me;
  const pendingKey = me.pendingTickets.join(',');
  useEffect(() => {
    setKeep(new Set(me.pendingTickets));
    // Auto-focus the first pending ticket so beginners immediately see its glowing path on the 3D map.
    if (me.pendingTickets.length > 0) setFocus(me.pendingTickets[0]!);
    else setFocus(null);
  }, [pendingKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Track the most recently claimed Route for subtle board feedback.
  useEffect(() => {
    const beforeClaims = prevClaims.current;
    for (const id of Object.keys(s.view.claims)) {
      if (!beforeClaims[id]) setLastClaim(id);
    }
    prevClaims.current = s.view.claims;
  }, [s.view.claims]);

  // Chime & toast cues: Your Turn, newly connected Destination ticket, and Final round!
  useEffect(() => {
    const nowMyTurn = s.legal !== null && s.view.phase !== 'ended';
    if (nowMyTurn && !prevMyTurn.current) playTurnChime(muted);
    prevMyTurn.current = nowMyTurn;

    const newlyDone = s.completed.filter((id) => !prevCompleted.current.has(id));
    if (newlyDone.length > 0) {
      playTicketChime(muted);
      const tk = MAP.tickets.find((x) => x.id === newlyDone[0]);
      if (tk) {
        const a = MAP.cities.find((c) => c.id === tk.a)?.name ?? tk.a;
        const b = MAP.cities.find((c) => c.id === tk.b)?.name ?? tk.b;
        setToast(t.toastTicketDone(a, b, tk.points));
      }
    }
    prevCompleted.current = new Set(s.completed);

    if (s.view.phase === 'finalRound' && prevPhase.current !== 'finalRound') {
      playFinalChime(muted);
      setToast(t.toastFinalRound);
    }
    prevPhase.current = s.view.phase;
  }, [s, muted]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  // Keyboard shortcuts: 1-5 for fixed views, L for label density.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return;
      const preset = viewByKey(e.key);
      if (preset) {
        setViewId(preset);
        setResetKey((k) => k + 1);
      } else if (e.key === 'l' || e.key === 'L') {
        setCompactLabels((c) => !c);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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
    if (compact && mode === 'second') {
      setMobileTab('play');
      setMobileCollapsed(false);
    }
  }, [compact, mode]);
  useEffect(() => {
    document.body.dataset.screen = mode === 'ended' ? 'end' : 'table';
    const yours = mode === 'turn' || mode === 'second' || mode === 'claim' || mode === 'tickets';
    document.title = mode === 'ended'
      ? t.tab(t.tabEnded, t.game)
      : yours
        ? `● ${t.tab(t.tabYourTurn, t.game)}`
        : t.tab(t.tabWaiting(waitingFor(s)), t.game);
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
    if (compact) {
      return {
        left: 6,
        top: (top?.bottom ?? 0) + 4,
        right: window.innerWidth - 6,
        bottom: (tray?.top ?? window.innerHeight) - 6,
      };
    }
    return {
      left: 12,
      top: (top?.bottom ?? 0) + 4,
      right: (side?.left ?? window.innerWidth) - 10,
      bottom: (tray?.top ?? window.innerHeight) - 34,
    };
  }, [compact]);

  const onRoute = useCallback((route: RouteId) => {
    if (mode !== 'turn' && mode !== 'claim') {
      room.refuse(mode === 'wait' ? 'notYourTurn' : mode === 'second' ? 'drawInProgress' : mode === 'tickets' ? 'ticketsPending' : null);
      return;
    }
    if (s.legal?.payments[route]) {
      setSelected(route);
      setChoice(0);
      room.refuse(null);
    } else if (s.view.claims[route]) {
      room.refuse('routeAlreadyClaimed');
    } else {
      room.refuse(s.legal?.why[route] ?? null);
    }
  }, [mode, s, room]);

  const onHover = useCallback((route: RouteId | null, x: number, y: number) => {
    setHovered((old) => (old === route ? old : route));
    const el = tooltip.current;
    if (el) el.style.transform = `translate(${Math.round(x + 16)}px, ${Math.round(y + 14)}px)`;
  }, []);

  const claim = () => {
    const option = selected ? s.legal?.payments[selected]?.[choice] : undefined;
    if (selected && option) room.send({ type: 'claimRoute', routeId: selected, cards: option.cards });
  };

  const toggleMute = () => {
    setMuted((m) => {
      const next = !m;
      saveMuted(next);
      return next;
    });
  };

  const error = problem
    ? (problem in t.ruleErrors ? t.ruleErrors[problem as keyof typeof t.ruleErrors] : problem === 'notConnected' ? t.notConnected : problem === 'noSeat' ? t.noSeatError : t.badMessage)
    : null;

  const layoutKey = compact
    ? `m:${mobileTab}:${mobileCollapsed ? 1 : 0}:${mode === 'claim' || mode === 'tickets' ? mode : 'dock'}`
    : 'd';

  return (
    <div className={`table${compact ? ' mobile' : ''}${compactLabels ? ' compact-labels' : ''}`} data-mode={mode} data-me={s.you} data-view={viewId} style={{ ['--player' as string]: me.color }}>
      <div className="scene">
        <Canvas
          frameloop={showStats ? 'always' : 'demand'}
          shadows="percentage"
          orthographic
          dpr={[1, 1.6]}
          camera={{ position: [0, 48, 32], near: 0.1, far: 300 }}
          gl={{ antialias: true, toneMapping: ACESFilmicToneMapping, toneMappingExposure: 0.95 }}
        >
          <Board
            world={world}
            claims={s.view.claims}
            colors={colors}
            lit={lit}
            selected={stillLegal ? selected : null}
            externalHover={hudHover}
            path={pathRoutes}
            focusCities={focusCities}
            lastClaim={lastClaim}
            marks={marks}
            labels={labels}
            freeRect={freeRect}
            viewId={viewId}
            resetKey={resetKey}
            layoutKey={layoutKey}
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
      {toast ? <div className="toast" role="status" data-toast>{toast}</div> : null}
      {!online ? <div className="offline" data-offline>{t.reconnecting}</div> : null}
      <Header
        s={s}
        mode={mode}
        error={error}
        roomCode={roomCode}
        lit={lit}
        muted={muted}
        compact={compact}
        onToggleMute={toggleMute}
        onOpenRules={onOpenRules}
        onPickRoute={onRoute}
        onHoverRoute={setHudHover}
      />
      {!compact ? (
        <>
          <aside className="side" data-panel="side">
            <Scoreboard s={s} />
            {mode === 'claim' && selected ? (
              <ClaimPanel s={s} route={selected} choice={choice} setChoice={setChoice} onClaim={claim} onCancel={() => { setSelected(null); room.refuse(null); }} />
            ) : null}
            {mode === 'tickets' ? (
              <TicketChoice
                s={s}
                keep={keep}
                toggle={(id, on) => setKeep((old) => { const next = new Set(old); if (on) next.add(id); else next.delete(id); return next; })}
                onFocus={setFocus}
                focus={focus}
                path={path}
                onKeep={() => room.send({ type: 'keepTickets', ticketIds: [...keep] })}
              />
            ) : null}
            <TicketPanel s={s} onFocus={setFocus} focus={focus} pinned={pinned} onPin={(id) => setPinned((old) => (old === id ? null : id))} path={path} />
            <LogPanel s={s} />
          </aside>
          <HandTray s={s} mode={mode} handAtStart={handAtStart.current} send={(a) => room.send(a)} />
          <ViewBar
            viewId={viewId}
            onSelectView={(id) => { setViewId(id); setResetKey((k) => k + 1); }}
            compactLabels={compactLabels}
            onToggleLabels={() => setCompactLabels((c) => !c)}
            showStats={showStats}
            statsRef={stats}
          />
        </>
      ) : (
        <MobileDock
          s={s}
          mode={mode}
          handAtStart={handAtStart.current}
          selected={stillLegal ? selected : null}
          choice={choice}
          setChoice={setChoice}
          onClaim={claim}
          onCancelClaim={() => { setSelected(null); room.refuse(null); }}
          keep={keep}
          toggleKeep={(id, on) => setKeep((old) => { const next = new Set(old); if (on) next.add(id); else next.delete(id); return next; })}
          onKeep={() => room.send({ type: 'keepTickets', ticketIds: [...keep] })}
          onFocus={setFocus}
          focus={focus}
          pinned={pinned}
          onPin={(id) => setPinned((old) => (old === id ? null : id))}
          path={path}
          send={(a) => room.send(a)}
          tab={mobileTab}
          setTab={setMobileTab}
          collapsed={mobileCollapsed}
          setCollapsed={setMobileCollapsed}
          viewId={viewId}
          onSelectView={(id) => { setViewId(id); setResetKey((k) => k + 1); }}
          compactLabels={compactLabels}
          onToggleLabels={() => setCompactLabels((c) => !c)}
          showStats={showStats}
          statsRef={stats}
        />
      )}
      {mode === 'ended' && showScores ? (
        <EndScreen
          s={s}
          lobbyReady={lobbyReady}
          onHide={() => setShowScores(false)}
          onPlayAgain={() => room.playAgain()}
          onBackToLobby={() => room.backToLobby()}
        />
      ) : null}
      {mode === 'ended' && !showScores ? <button className="primary show-scores" onClick={() => setShowScores(true)}>{t.showScores}</button> : null}
    </div>
  );
}
