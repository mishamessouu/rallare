// The live 3D Board behind the front page and the Lobby: a real Game that
// plays itself, slowly, on the real Rules. Loaded after the page is readable.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CityId, PlayerId, RouteId } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import type { Rect } from './board/Board.js';
import { Stage, type Journey } from './board/Stage.js';
import { Host } from './local/host.js';
import { fastForward, LOCAL_SEATS, nextAuto } from './local/local-room.js';

const SEED = 7;
/** Turns already played when the page opens: enough lines to look like a good fight. */
const TURNS = 72;
const CLAIM_EVERY_MS = 4200;
const TRAIN_EVERY_MS = 13_000;
const NONE: ReadonlySet<string> = new Set();
const colors = Object.fromEntries(LOCAL_SEATS.map((s) => [s.id, s.color])) as Record<PlayerId, string>;
const nothing = () => {};

export default function Backdrop() {
  const host = useMemo(() => {
    const h = new Host(US_MAP, LOCAL_SEATS, SEED);
    fastForward(h, TURNS);
    return h;
  }, []);
  const [claims, setClaims] = useState(host.state.claims);
  const [lastClaim, setLastClaim] = useState<RouteId | null>(null);
  const [journey, setJourney] = useState<Journey | null>(null);
  const [shown, setShown] = useState(false);
  const labels = useRef(new Map<CityId, HTMLElement>());
  const stats = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const show = setTimeout(() => setShown(true), 120);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (calm) return () => clearTimeout(show);
    const claim = setInterval(() => {
      if (document.hidden) return;
      const route = playToNextClaim(host);
      if (!route) return;
      setClaims(host.state.claims);
      setLastClaim(route);
    }, CLAIM_EVERY_MS);
    let run = 0;
    const train = () => {
      if (document.hidden) return;
      const player = LOCAL_SEATS[run % LOCAL_SEATS.length]!;
      const routes = longRide(host.state.claims, player.id);
      if (routes.length > 1) setJourney({ id: `ride-${run}`, routes, color: player.color });
      run++;
    };
    const first = setTimeout(train, 2500);
    const trains = setInterval(train, TRAIN_EVERY_MS);
    return () => { clearTimeout(show); clearTimeout(first); clearInterval(claim); clearInterval(trains); };
  }, [host]);

  return (
    <div className={`backdrop${shown ? ' shown' : ''}`} aria-hidden="true">
      <Stage
        attract
        claims={claims}
        colors={colors}
        lit={NONE}
        selected={null}
        externalHover={null}
        path={NONE}
        focusCities={NONE}
        lastClaim={lastClaim}
        marks={[]}
        labels={labels}
        freeRect={freeRect}
        viewId="full"
        resetKey={0}
        journey={journey}
        stats={stats}
        statsText={() => ''}
        onRoute={nothing}
        onHover={nothing}
      />
    </div>
  );
}

/** Where the Board may stand: beside the words on a wide screen, above them on a phone. */
function freeRect(): Rect {
  const w = window.innerWidth;
  const h = window.innerHeight;
  return w > 900 ? { left: w * 0.36, top: 0, right: w * 1.04, bottom: h } : { left: 0, top: 0, right: w, bottom: h * 0.5 };
}

/** Plays on until somebody claims a Route. Null when the Game has ended. */
function playToNextClaim(host: Host): RouteId | null {
  for (let i = 0; i < 200; i++) {
    const next = nextAuto(host, null);
    if (!next || !host.act(next.player, next.action).ok) return null;
    if (next.action.type === 'claimRoute') return next.action.routeId;
  }
  return null;
}

/** The longest ride on one Player's Routes that visits no City twice. */
function longRide(claims: Record<RouteId, PlayerId>, player: PlayerId): RouteId[] {
  const own = US_MAP.routes.filter((r) => claims[r.id] === player);
  let best: { length: number; routes: RouteId[] } = { length: 0, routes: [] };
  const walk = (city: CityId, seen: CityId[], routes: RouteId[], length: number) => {
    if (length > best.length) best = { length, routes };
    for (const r of own) {
      if (r.a !== city && r.b !== city) continue;
      const next = r.a === city ? r.b : r.a;
      if (!seen.includes(next)) walk(next, [...seen, next], [...routes, r.id], length + r.length);
    }
  };
  for (const city of US_MAP.cities) walk(city.id, [city.id], [], 0);
  return best.routes;
}
