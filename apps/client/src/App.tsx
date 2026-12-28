// The 3D Claytable Room page. One browser follows one Room from Join -> Lobby
// -> 3D Game table -> End screen -> Play again. It draws what the server sends
// and sends Lobby requests or Game Actions back; it decides no rule.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Action, CityId, PlayerId, RouteId, TicketId } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import type { RoomLink, SeatProblem, SeatState } from './table-state.js';
import type { Rect, TicketMark } from './board/Board.js';
import { howToDraw } from './board/how-to-draw.js';
import { Stage, type Journey } from './board/Stage.js';
import { viewByKey, type ViewId } from './board/views.js';
import { HandFan, MarketPanel } from './cards.js';
import { EndScreen } from './end-screen.js';
import { Wordmark } from './brand.js';
import { changedPlaces, Flights } from './flights.js';
import { ClaimPanel, LogLines, nameOf, PlayerPlates, routeName, routeOf, StatusLine, TableMenu, TicketChoice, TicketRail, Tooltip, type PointAt } from './hud.js';
import { inIdle } from './idle.js';
import { GoneScreen, JoinScreen, LobbyScreen } from './lobby.js';
import { t } from './messages.js';
import { claimsAgain, modeOf, waitingFor, whyNever } from './mode.js';
import { useRoom } from './room.js';
import { RulesModal } from './rules-modal.js';
import { Moments } from './moments.js';
import { sound } from './sound.js';
import { closedRoutes, ticketPath, wantedRoutes } from './ticket-path.js';

const MAP = US_MAP;
const NOTICE_MS = 7000;
const showStats = new URLSearchParams(location.search).has('stats');

interface Layout { u: number; phone: boolean; handWidth: number; handCard: number; marketCard: number }

/** Sizes that follow the window: `u` is one pixel at 1440 x 860. */
function layoutNow(): Layout {
  const { innerWidth: w, innerHeight: h } = window;
  const phone = w <= 760;
  const u = phone ? 0.86 : Math.max(0.72, Math.min(1.8, w / 1440, h / 860));
  return {
    u,
    phone,
    // The outer cards lean out past the fan.
    handWidth: phone ? w - 52 : w - 640 * u,
    handCard: phone ? 66 : 104 * u,
    marketCard: phone ? Math.min(60, (w - 50) / 6) : 84 * u,
  };
}

function useLayout(): Layout {
  const [layout, setLayout] = useState(layoutNow);
  useEffect(() => {
    const update = () => setLayout(layoutNow());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return layout;
}

/** The value from before, until the browser has shown a frame. What a click changes further away comes right after what it asked for. */
function useNextFrame<T>(value: T): T {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    let timer = 0;
    const frame = requestAnimationFrame(() => { timer = window.setTimeout(() => setShown(value)); });
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [value]);
  return shown;
}

/** True while the ending tells the scores: the race then covers the bottom of the Board. */
function useCeremony(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const look = () => setOn('ceremony' in document.body.dataset);
    const watch = new MutationObserver(look);
    watch.observe(document.body, { attributeFilter: ['data-ceremony'] });
    look();
    return () => watch.disconnect();
  }, []);
  return on;
}

/** `exit` is where a person goes who leaves the table. */
export function App({ room, exit = '/' }: { room: RoomLink; exit?: string }) {
  const snap = useRoom(room);
  const [rulesOpen, setRulesOpen] = useState(false);

  useEffect(() => {
    document.body.dataset.version = String(snap.version);
  }, [snap.version]);

  const modal = rulesOpen ? <RulesModal onClose={() => setRulesOpen(false)} /> : null;

  if (snap.gone) return <><GoneScreen reason={snap.gone} />{modal}</>;

  if (snap.state) {
    return (
      <>
        <Table
          room={room}
          s={snap.state}
          online={snap.online}
          problem={snap.problem}
          lobbyReady={snap.lobby !== null}
          onOpenRules={() => setRulesOpen(true)}
          exit={exit}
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
  s,
  online,
  problem,
  lobbyReady,
  onOpenRules,
  exit,
}: {
  room: RoomLink;
  s: SeatState;
  online: boolean;
  problem: SeatProblem | null;
  lobbyReady: boolean;
  onOpenRules: () => void;
  exit: string;
}) {
  const layout = useLayout();
  const ceremony = useCeremony();
  const [selected, setSelected] = useState<RouteId | null>(null);
  const [choice, setChoice] = useState(0);
  /** The Route this Player wants to claim on their next Turn. */
  const [plan, setPlan] = useState<RouteId | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [keep, setKeep] = useState<Set<TicketId>>(new Set());
  const [focus, setFocus] = useState<TicketId | null>(null);
  const [pinned, setPinned] = useState<TicketId | null>(null);
  const [hudHover, setHudHover] = useState<RouteId | null>(null);
  const [viewId, setViewId] = useState<ViewId>('full');
  const [resetKey, setResetKey] = useState(0);
  const [compactLabels, setCompactLabels] = useState(layout.phone);
  useEffect(() => setCompactLabels(layout.phone), [layout.phone]);
  const [showScores, setShowScores] = useState(true);
  const [journey, setJourney] = useState<Journey | null>(null);
  const [highlight, setHighlight] = useState<RouteId[] | null>(null);

  // Our typeface has no check mark, and the first search for one in the fonts of the computer takes longer than
  // a frame. It would come with the first finished ticket, in the middle of the Claim.
  useEffect(() => inIdle(() => {
    const g = document.createElement('canvas').getContext('2d');
    for (const font of ['900 11px system-ui, sans-serif', `800 11px ${getComputedStyle(document.body).fontFamily}`]) if (g) { g.font = font; g.measureText('✓'); }
  }), []);

  const labels = useRef(new Map<CityId, HTMLElement>());
  const tooltip = useRef<PointAt | null>(null);
  const stats = useRef<HTMLElement | null>(null);
  const lastDraw = useRef<Action | null>(null);
  const prevClaims = useRef<Record<RouteId, PlayerId>>(s.view.claims);
  const [lastClaim, setLastClaim] = useState<RouteId | null>(null);

  const me = s.view.me;
  const pendingKey = me.pendingTickets.join(',');
  useEffect(() => {
    // Every ticket is a risk, so the Player ticks each one.
    setKeep(new Set());
    // Light the first ticket at once, so a new Player sees what a ticket means on the Map.
    setFocus(me.pendingTickets[0] ?? null);
  }, [pendingKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    for (const id of Object.keys(s.view.claims)) if (!prevClaims.current[id]) setLastClaim(id);
    prevClaims.current = s.view.claims;
  }, [s.view.claims]);

  // Every new Market card flips in: count what each place has shown.
  const market = useRef({ cards: s.view.market, fresh: s.view.market.map(() => 0) });
  if (market.current.cards !== s.view.market) {
    const changed = new Set(changedPlaces(market.current.cards, s.view.market));
    // The same colour again looks like no change, but this Player knows which one they took.
    const drawn = lastDraw.current;
    if (drawn?.type === 'drawMarket') changed.add(drawn.index);
    market.current = { cards: s.view.market, fresh: s.view.market.map((_, i) => (market.current.fresh[i] ?? 0) + (changed.has(i) ? 1 : 0)) };
  }

  // A selected Route that is no longer claimable closes the Claim panel.
  const stillLegal = selected !== null && Boolean(s.legal?.payments[selected]);
  useEffect(() => {
    if (selected !== null && !stillLegal) { setSelected(null); setChoice(0); }
  }, [selected, stillLegal]);
  const mode = modeOf(s, stillLegal ? selected : null);

  // The plan: open it when the Turn comes, and say so when it is no longer possible.
  const turnKey = s.legal && !s.secondDraw ? s.turns : null;
  const openedTurn = useRef(turnKey);
  useEffect(() => {
    const newTurn = turnKey !== null && turnKey !== openedTurn.current;
    openedTurn.current = turnKey;
    if (!plan) return;
    const holder = s.view.claims[plan];
    const never = holder ? null : whyNever(s, routeOf(plan)!);
    if (holder || never || !claimsAgain(s)) {
      setPlan(null);
      if (never) setNotice((never === 'notEnoughTrainPieces' ? t.planTooLong : t.planClosed)(routeName(plan)));
      else if (holder && holder !== s.you) { setNotice(t.planTaken(nameOf(s, holder), routeName(plan))); sound.play('error'); }
    } else if (newTurn && s.legal?.payments[plan]) {
      setSelected(plan);
      setChoice(0);
    }
  }, [s, plan, turnKey]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  // A refusal fades like every other notice.
  useEffect(() => {
    if (!problem) return;
    const timer = setTimeout(() => room.refuse(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [problem, room]);

  useEffect(() => {
    document.body.dataset.screen = mode === 'ended' ? 'end' : 'table';
    document.title = mode === 'ended'
      ? t.tab(t.tabEnded, t.game)
      : mode === 'wait'
        ? t.tab(t.tabWaiting(waitingFor(s)), t.game)
        : `● ${t.tab(t.tabYourTurn, t.game)}`;
  }, [mode, s]);

  const lit = useMemo(() => new Set<RouteId>(mode === 'turn' || mode === 'claim' ? Object.keys(s.legal?.payments ?? {}) : []), [mode, s]);
  const colors = useMemo(() => Object.fromEntries(s.seats.map((p) => [p.id, p.color])) as Record<PlayerId, string>, [s.seats]);
  // By their names: every new state of the Game has new lists, and new marks make the labels look for new places.
  const ticketsShown = [...me.tickets, ...me.pendingTickets].join();
  const marks = useMemo<TicketMark[]>(() => citiesOf(ticketsShown.split(',')).map((city) => ({ city, color: me.color })), [ticketsShown, me.color]);
  const ticketCities = useMemo(() => new Set(marks.map((m) => m.city)), [marks]);
  const doneCities = useMemo(() => new Set(citiesOf(s.completed)), [s.completed]);

  const closed = useMemo(() => closedRoutes(MAP, s.view.claims, me.id, s.seats.length), [s.view.claims, me.id, s.seats.length]);

  // The ticket the Player points at, or else the one they clicked: its way along the Tracks lights up.
  const shownTicket = focus ?? (pinned && me.tickets.includes(pinned) ? pinned : null);
  const path = useMemo(() => {
    const tk = shownTicket ? MAP.tickets.find((x) => x.id === shownTicket) : undefined;
    return tk ? ticketPath(MAP, s.view.claims, me.id, tk.a, tk.b, closed) : null;
  }, [shownTicket, s.view.claims, me.id, closed]);
  const pathRoutes = useMemo(() => new Set<RouteId>(highlight ?? (path && path.kind !== 'blocked' ? path.needed : [])), [path, highlight]);
  const focusCities = useMemo(() => new Set(citiesOf(shownTicket ? [shownTicket] : [])), [shownTicket]);

  const cityLabels = useMemo(() => (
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
  ), [ticketCities, doneCities, focusCities]);

  const openTickets = me.tickets.filter((id) => !s.completed.includes(id)).join();
  const wanted = useMemo(() => wantedRoutes(MAP, s.view.claims, me.id, openTickets.split(','), closed), [s.view.claims, me.id, openTickets, closed]);

  /** The part of the screen the Map can fill. The corners lie on the sea, so they may cover it a little. */
  const freeRect = useCallback((): Rect => {
    const box = (name: string) => document.querySelector(`[data-panel="${name}"]`)?.getBoundingClientRect();
    // Where the race will stand: it still slides in when this runs.
    const race = document.querySelector<HTMLElement>('.race')?.offsetTop;
    const bottom = box('choose') ?? box('status') ?? (layout.phone ? box('market') : undefined) ?? box('tray');
    const top = (layout.phone ? box('tickets') : undefined) ?? box('top');
    return { left: 6, top: (top?.bottom ?? 0) + 4, right: window.innerWidth - (layout.phone ? 6 : 52 * layout.u), bottom: (race ?? bottom?.top ?? window.innerHeight) - 4 };
  }, [layout.phone, layout.u]);

  const send = useCallback((action: Action) => {
    setNotice(null);
    if (room.send(action)) lastDraw.current = action.type === 'drawMarket' || action.type === 'drawDeck' ? action : null;
  }, [room]);

  const onRoute = useCallback((route: RouteId) => {
    setNotice(null);
    if (mode === 'wait' || mode === 'second') {
      // Planning ahead (docs/pillars.md, pillar 5): a second click drops the plan.
      if (s.view.claims[route] || !claimsAgain(s)) return;
      const never = whyNever(s, routeOf(route)!);
      if (never) { sound.play('error'); room.refuse(never); return; }
      sound.play('click');
      tooltip.current?.(null, 0, 0);
      setPlan((old) => (old === route ? null : route));
      room.refuse(null);
    } else if (s.legal?.payments[route]) {
      sound.play('click');
      tooltip.current?.(null, 0, 0);
      setSelected(route);
      setChoice(0);
      room.refuse(null);
    } else if (mode !== 'ended') {
      sound.play('error');
      room.refuse(mode === 'tickets' ? 'ticketsPending' : s.view.claims[route] ? 'routeAlreadyClaimed' : s.legal?.why[route] ?? null);
    }
  }, [mode, s, room]);

  const onHover = useCallback<PointAt>((route, x, y) => tooltip.current?.(route, x, y), []);

  const payment = stillLegal && selected ? s.legal?.payments[selected]?.[choice] ?? null : null;
  // The Claim panel first, then the cards that stand up in the hand. Cards that have left the hand never wait.
  const late = useNextFrame(useMemo(() => ({ hand: me.hand, payment }), [me.hand, payment]));
  // The panels that nobody looks at in the moment of a click come one frame after its answer.
  const aside = useNextFrame(useMemo(() => ({ s, mode, lit }), [s, mode, lit]));
  const claim = () => {
    if (!selected || !payment) return;
    sound.play('claim');
    send({ type: 'claimRoute', routeId: selected, cards: payment.cards });
  };
  const cancel = () => { setSelected(null); room.refuse(null); };

  // These stay the same from one render to the next. So a pointer that moves over the table
  // renders the tooltip or the tickets, and not every panel again.
  const selectView = useCallback((id: ViewId) => { setViewId(id); setResetKey((k) => k + 1); }, []);
  const toggleLabels = useCallback(() => setCompactLabels((c) => !c), []);
  const dropPlan = useCallback(() => setPlan(null), []);
  const endGame = useMemo(() => (room.endGame ? () => room.endGame?.() : null), [room]);
  const drawMarket = useCallback((index: number) => send({ type: 'drawMarket', index }), [send]);
  const drawDeck = useCallback(() => send({ type: 'drawDeck' }), [send]);
  const drawTickets = useCallback(() => send({ type: 'drawTickets' }), [send]);
  const pin = useCallback((id: TicketId) => setPinned((old) => (old === id ? null : id)), []);

  // Keys: 1-5 for the views, L for the City names, Enter and Escape for a Claim.
  const keys = useRef({ claim, cancel, mode });
  keys.current = { claim, cancel, mode };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('[aria-modal="true"]')) return;
      if (keys.current.mode === 'claim') {
        if (e.key === 'Escape') return keys.current.cancel();
        // On a button, Enter already clicks that button. A key held down since the Route was picked does not pay for it.
        if (e.key === 'Enter' && !e.repeat && !target?.closest('button, a')) return keys.current.claim();
      }
      if (target?.matches('input:not([type="radio"]):not([type="checkbox"]), textarea')) return;
      const preset = viewByKey(e.key);
      // The Photo board has no view from the top.
      if (preset && (preset !== 'top' || howToDraw.snapshot() === '3d')) selectView(preset);
      else if (e.key === 'l' || e.key === 'L') toggleLabels();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const error = problem
    ? (problem in t.ruleErrors ? t.ruleErrors[problem as keyof typeof t.ruleErrors] : problem === 'notConnected' ? t.notConnected : problem === 'noSeat' ? t.noSeatError : t.badMessage)
    : null;
  const px = (n: number) => `${n.toFixed(2)}px`;

  return (
    <div
      className={`table${layout.phone ? ' phone' : ''}${compactLabels ? ' compact-labels' : ''}`}
      data-mode={mode}
      data-me={s.you}
      data-view={viewId}
      style={{ ['--player' as string]: me.color, ['--u' as string]: px(layout.u), ['--hand-card' as string]: px(layout.handCard), ['--market-card' as string]: px(layout.marketCard) }}
    >
      <div className="scene">
        <Stage
          claims={s.view.claims}
          colors={colors}
          lit={lit}
          selected={stillLegal ? selected : plan}
          externalHover={hudHover}
          path={pathRoutes}
          focusCities={focusCities}
          lastClaim={lastClaim}
          marks={marks}
          labels={labels}
          freeRect={freeRect}
          viewId={viewId}
          resetKey={resetKey}
          layoutKey={mode === 'tickets' ? 'tickets' : ceremony ? 'ceremony' : mode === 'ended' ? 'ended' : 'play'}
          stats={stats}
          statsText={t.stats}
          alwaysDraw={showStats}
          journey={journey}
          onRoute={onRoute}
          onHover={onHover}
        />
      </div>
      {cityLabels}

      <Wordmark className="table-brand" />
      <PlayerPlates s={aside.s} showFinal={mode === 'ended' && !showScores} />
      <TableMenu
        viewId={viewId}
        onSelectView={selectView}
        compactLabels={compactLabels}
        onToggleLabels={toggleLabels}
        onOpenRules={onOpenRules}
        exit={exit}
      />

      {mode === 'ended' ? null : (
        <>
          <div className="centre">
            {mode === 'claim' && selected ? (
              <ClaimPanel s={s} route={selected} choice={choice} error={error} setChoice={setChoice} onClaim={claim} onCancel={cancel} />
            ) : mode === 'tickets' ? (
              <TicketChoice
                s={s}
                keep={keep}
                error={error}
                toggle={(id, on) => setKeep((old) => { const next = new Set(old); if (on) next.add(id); else next.delete(id); return next; })}
                onFocus={setFocus}
                focus={focus}
                path={path}
                onKeep={() => send({ type: 'keepTickets', ticketIds: [...keep] })}
              />
            ) : (
              <StatusLine
                s={s}
                mode={mode}
                error={error}
                notice={notice}
                lit={lit}
                wanted={wanted}
                onEndGame={endGame}
                plan={plan}
                onDropPlan={dropPlan}
                onPickRoute={onRoute}
                onHoverRoute={setHudHover}
              />
            )}
          </div>
          <HandFan hand={me.hand} width={layout.handWidth} cardWidth={layout.handCard} paying={late.hand === me.hand ? late.payment : payment} />
          <TicketRail
            {...aside}
            onFocus={setFocus}
            focus={focus}
            pinned={pinned}
            onPin={pin}
            path={path}
            onDraw={drawTickets}
          />
          <div className="right">
            <LogLines s={aside.s} />
            <MarketPanel s={s} mode={mode} fresh={market.current.fresh} onMarket={drawMarket} onDeck={drawDeck} />
          </div>
        </>
      )}

      <Tooltip point={tooltip} s={s} lit={lit} mode={mode} />
      <Flights s={s} lastDraw={lastDraw} />
      <Moments s={s} onJourney={setJourney} />
      {!online ? <div className="offline" data-offline>{t.reconnecting}</div> : null}
      {showStats ? <span className="stats" ref={stats} data-stats>…</span> : null}
      {mode === 'ended' && showScores ? (
        <EndScreen
          s={s}
          lobbyReady={lobbyReady}
          online={online}
          onHide={() => setShowScores(false)}
          onPlayAgain={() => room.playAgain()}
          onHighlight={setHighlight}
        />
      ) : null}
      {mode === 'ended' && !showScores ? <button className="primary show-scores" onClick={() => setShowScores(true)}>{t.showScores}</button> : null}
    </div>
  );
}

/** The Cities that these Destination tickets name, each once. */
function citiesOf(tickets: readonly TicketId[]): CityId[] {
  return [...new Set(tickets.flatMap((id) => {
    const tk = MAP.tickets.find((x) => x.id === id);
    return tk ? [tk.a, tk.b] : [];
  }))];
}
