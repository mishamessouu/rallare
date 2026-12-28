// The live Board behind the front page and the Lobby: a real Game that plays
// itself, slowly. It was played on the real Rules before (local/front-game.json),
// so a slow computer has nothing to work out. Loaded after the page is readable.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CityId, PlayerId, RouteId } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import { PLAYER_COLORS } from '../../server/src/protocol.js';
import type { Rect } from './board/Board.js';
import { Stage, type Journey } from './board/Stage.js';
import game from './local/front-game.json';

/** Every Claim of that Game, in order: the Route and who claimed it. */
const CLAIMS = game as [RouteId, PlayerId][];
/** Claims that stand when the page opens: enough lines to look like a good fight. */
const STANDING = 24;
const CLAIM_EVERY_MS = 4200;
const TRAIN_EVERY_MS = 13_000;
const NONE: ReadonlySet<string> = new Set();
const PLAYERS: PlayerId[] = ['s0', 's1', 's2', 's3'];
const colors = Object.fromEntries(PLAYERS.map((id, i) => [id, PLAYER_COLORS[i]!])) as Record<PlayerId, string>;
const nothing = () => {};

export default function Backdrop() {
  const [count, setCount] = useState(STANDING);
  const claims = useMemo(() => Object.fromEntries(CLAIMS.slice(0, count)) as Record<RouteId, PlayerId>, [count]);
  const lastClaim = count > STANDING ? CLAIMS[count - 1]![0] : null;
  const latest = useRef(claims);
  latest.current = claims;
  const [journey, setJourney] = useState<Journey | null>(null);
  const labels = useRef(new Map<CityId, HTMLElement>());
  const stats = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const claim = setInterval(() => { if (!document.hidden) setCount((n) => Math.min(n + 1, CLAIMS.length)); }, CLAIM_EVERY_MS);
    let run = 0;
    const train = () => {
      if (document.hidden) return;
      const player = PLAYERS[run % PLAYERS.length]!;
      const routes = longRide(latest.current, player);
      if (routes.length > 1) setJourney({ id: `ride-${run}`, routes, color: colors[player]! });
      run++;
    };
    const first = setTimeout(train, 2500);
    const trains = setInterval(train, TRAIN_EVERY_MS);
    return () => { clearTimeout(first); clearInterval(claim); clearInterval(trains); };
  }, []);

  return (
    <div className="backdrop" aria-hidden="true">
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
