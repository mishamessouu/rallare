// The moments of a Game that make friends shout: points for a Claim, a
// finished Destination ticket, the Final round, a new Longest line, your Turn.
// It watches the table state and shows what changed. Points pop on the Route
// itself; everything else takes the stage at the top, one at a time.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CityId, PlayerId, RouteId } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import type { Journey } from './board/Stage.js';
import { t } from './messages.js';
import { Confetti } from './moments-confetti.js';
import { momentsBetween, type Moment } from './moments-diff.js';
import { useTurnSignal } from './moments-turn-signal.js';
import { sound } from './sound.js';
import type { SeatState } from './table-state.js';
import './moments.css';

type Shown<K extends Moment['kind'] = Moment['kind']> = Extract<Moment, { kind: K }> & { key: number };

/** How long each moment stays, in milliseconds. */
const STAY: Record<Moment['kind'], number> = { claim: 1700, ticket: 2450, final: 2450, line: 2100, lost: 2400, turn: 1350 };
/** The Wagons drop one by one (board/Board.tsx); the points pop when the last one lands. */
const landing = (length: number) => 300 + length * 130;

const cityName = (id: CityId) => US_MAP.cities.find((c) => c.id === id)?.name ?? id;
const routeOf = (id: RouteId) => US_MAP.routes.find((r) => r.id === id);
const routeName = (id: RouteId) => {
  const r = routeOf(id);
  return r ? t.routeName(cityName(r.a), cityName(r.b)) : id;
};
const ticketName = (id: string) => {
  const tk = US_MAP.tickets.find((x) => x.id === id);
  return tk ? t.ticketName(cityName(tk.a), cityName(tk.b)) : id;
};

/** Shows moments one after the other. `start` runs when one begins and may refuse it. */
function useLane(start: (m: Shown) => boolean) {
  const [current, setCurrent] = useState<Shown | null>(null);
  const lane = useRef({ queue: [] as { m: Shown; notBefore: number }[], timer: 0, busy: false, start });
  lane.current.start = start;
  const next = useCallback(() => {
    const l = lane.current;
    const item = l.queue[0];
    if (!item) { l.busy = false; setCurrent(null); return; }
    l.busy = true;
    const wait = item.notBefore - performance.now();
    if (wait > 0) { setCurrent(null); l.timer = window.setTimeout(next, wait); return; }
    l.queue.shift();
    if (!l.start(item.m)) { next(); return; }
    setCurrent(item.m);
    l.timer = window.setTimeout(next, STAY[item.m.kind]);
  }, []);
  const push = useCallback((m: Shown, delay: number) => {
    lane.current.queue.push({ m, notBefore: performance.now() + delay });
    if (!lane.current.busy) next();
  }, [next]);
  const clear = useCallback(() => { lane.current.queue = []; }, []);
  useEffect(() => () => clearTimeout(lane.current.timer), []);
  return { current, push, clear };
}

export function Moments({ s, onJourney }: { s: SeatState; onJourney?: (journey: Journey) => void }) {
  useTurnSignal(s);

  // The music gets tense in the Final round.
  const tense = s.view.phase === 'finalRound';
  useEffect(() => {
    sound.setTension(tense);
    return () => sound.setTension(false);
  }, [tense]);
  const before = useRef(s);
  const latest = useRef({ s, onJourney });
  latest.current = { s, onJourney };
  const keys = useRef(0);

  const start = useCallback((m: Shown): boolean => {
    const now = latest.current;
    switch (m.kind) {
      case 'claim': sound.play('points'); break;
      case 'final': sound.play('final'); break;
      case 'ticket':
        sound.play('ticket');
        if (m.routes.length > 0) now.onJourney?.({ id: `${m.ticket}:${now.s.turns}`, routes: m.routes, color: now.s.view.me.color });
        break;
      case 'turn':
        // Already over, for example after a quick Claim: say nothing.
        if (now.s.legal === null) return false;
        sound.play('turn');
        break;
      default:
    }
    return true;
  }, []);
  const pops = useLane(start);
  const stage = useLane(start);

  useEffect(() => {
    const old = before.current;
    before.current = s;
    if (old === s) return;
    if (s.view.phase === 'ended') stage.clear();
    let landed = 0;
    for (const m of momentsBetween(old, s, US_MAP)) {
      const shown = { ...m, key: ++keys.current };
      if (m.kind === 'claim') {
        landed = Math.max(landed, landing(m.length));
        pops.push(shown, landing(m.length));
      } else {
        stage.push(shown, m.kind === 'turn' ? Math.min(landed, 500) : landed + (landed ? 350 : 0));
      }
    }
  }, [s, pops, stage]);

  const pop = pops.current;
  const main = stage.current;
  return (
    <div className="moments" aria-live="polite">
      {pop?.kind === 'claim' ? <Points key={pop.key} m={pop} s={s} /> : null}
      {main ? <Main key={main.key} m={main} s={s} /> : null}
    </div>
  );
}

const colorOf = (s: SeatState, id: PlayerId) => s.seats.find((p) => p.id === id)?.color ?? 'var(--rust)';
const nameOf = (s: SeatState, id: PlayerId) => (id === s.you ? t.youName : s.seats.find((p) => p.id === id)?.name ?? id);

/** "+7" on the Route itself, found through the labels of its two Cities. */
function Points({ m, s }: { m: Shown<'claim'>; s: SeatState }) {
  const at = useMemo(() => {
    const r = routeOf(m.route);
    const spots = r ? [r.a, r.b].flatMap((id) => document.querySelector(`[data-city="${id}"]`)?.getBoundingClientRect() ?? []).filter((b) => b.width > 0) : [];
    const middle = (pick: (b: DOMRect) => number) => spots.reduce((sum, b) => sum + pick(b), 0) / spots.length;
    const x = spots.length === 2 ? middle((b) => b.x + b.width / 2) : innerWidth / 2;
    const y = spots.length === 2 ? middle((b) => b.y + b.height / 2) + 10 : innerHeight * 0.4;
    return { left: Math.min(Math.max(x, 150), innerWidth - 150), top: Math.min(Math.max(y, 150), innerHeight - 150) };
  }, [m.route]);
  const color = colorOf(s, m.player);
  const big = m.length >= 5;
  return (
    <div className={`m-points${big ? ' big' : ''}`} style={{ ...at, ['--c' as string]: color }}>
      {big ? <i className="m-ring" /> : null}
      <strong>{t.momentPoints(m.points)}</strong>
      <span>{t.momentClaimBy(nameOf(s, m.player), routeName(m.route))}</span>
      {big ? <Confetti colors={[color, '#fff6df', '#ffd838']} count={m.length === 6 ? 70 : 40} from={[{ x: at.left / innerWidth, y: at.top / innerHeight }]} power={0.55} /> : null}
    </div>
  );
}

function Main({ m, s }: { m: Shown; s: SeatState }) {
  switch (m.kind) {
    case 'turn':
      return <div className="m-turn" style={{ ['--c' as string]: s.view.me.color }}><i /><strong>{t.momentTurn}</strong><i /></div>;
    case 'final':
      return (
        <div className="m-final">
          <div>
            <strong>{t.momentFinal}</strong>
            <p>{m.by === s.you ? t.momentFinalWhyYou(m.pieces) : t.momentFinalWhy(nameOf(s, m.by), m.pieces)} {t.momentFinalTurns(m.turnsLeft)}</p>
          </div>
        </div>
      );
    case 'ticket': {
      const tk = US_MAP.tickets.find((x) => x.id === m.ticket);
      const color = s.view.me.color;
      return (
        <>
          <Confetti colors={[color, '#fff6df', '#ffd838', '#e8862e']} count={110} from={[{ x: 0.5, y: 0.22 }]} power={0.5} />
          <div className="m-ticket" style={{ ['--c' as string]: color }}>
            <small>{t.momentTicketDone}</small>
            <h2><span>{cityName(tk?.a ?? '')}</span><i /><span>{cityName(tk?.b ?? '')}</span></h2>
            <b>{t.momentPoints(m.points)}</b>
            <Stamp ok />
          </div>
        </>
      );
    }
    case 'line':
      return (
        <div className="m-chip" style={{ ['--c' as string]: colorOf(s, m.player) }}>
          <small>{t.momentLine}</small>
          <strong>{m.player === s.you ? t.momentLineYou(m.length) : t.momentLineBy(nameOf(s, m.player), m.length)}</strong>
        </div>
      );
    case 'lost':
      return (
        <div className="m-chip quiet" style={{ ['--c' as string]: colorOf(s, m.player) }}>
          <strong>{t.momentLost(nameOf(s, m.player), routeName(m.route))}</strong>
          <small>{m.extra === null ? t.momentLostAll(ticketName(m.ticket)) : t.momentLostExtra(ticketName(m.ticket), m.extra)}</small>
        </div>
      );
    default:
      return null;
  }
}

/** The rubber stamp on a Destination ticket: a check mark or a cross. */
export function Stamp({ ok }: { ok: boolean }) {
  return (
    <svg className={`stamp ${ok ? 'ok' : 'no'}`} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="27" />
      <circle cx="32" cy="32" r="21.5" className="thin" />
      <path d={ok ? 'M20 33l9 9 16-19' : 'M22 22l20 20M42 22L22 42'} />
    </svg>
  );
}
