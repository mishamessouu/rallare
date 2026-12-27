// The 3D Board: joins the World, the Tracks and trains, the camera, the City
// labels and the pointer. React renders only when the state changes. Every
// moving thing runs in useFrame and writes to buffers and DOM nodes.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { CityId, PlayerId, RouteId } from '@rallare/engine';
import { sound } from '../sound.js';
import { Beacons } from './beacons.js';
import { applyPose, cinematicPose, keepOnMap, mixPoses, nearPlane, readPose, shiftLens, viewPose, type CameraPose, type Rect } from './camera.js';
import { LAND_TOP, seatClay, SLOT_TOP } from './content.js';
import { placeLabels, type LabelBox } from './labels.js';
import { journeyPoints } from './journey.js';
import { Drift, JourneyTrain, Puffs } from './life.js';
import { clock } from './materials.js';
import { loadModels } from './models.js';
import { WAGON_KINDS } from './berths.js';
import { RAIL_TOP, Railway } from './railway.js';
import type { ViewId } from './views.js';
import { slotAt } from './tracks.js';
import { loadGround, type World } from './world.js';

export type { Rect } from './camera.js';

export interface TicketMark { city: CityId; color: string }

/** A train that runs along Claimed routes: the reward for a finished Destination ticket. */
export interface Journey {
  /** Changes for each new run. */
  id: string;
  /** Claimed routes in travel order, from the first City to the last. */
  routes: RouteId[];
  color: string;
}

export interface BoardProps {
  world: World;
  claims: Record<RouteId, PlayerId>;
  colors: Record<PlayerId, string>;
  /** Lit routes: the Routes the server says this Player can claim now. */
  lit: ReadonlySet<RouteId>;
  selected: RouteId | null;
  /** Optional Route hovered in the HUD (e.g. the Claimable routes list). */
  externalHover: RouteId | null;
  /** The Routes a Player still needs for the Destination ticket they point at: the Ticket path. */
  path: ReadonlySet<RouteId>;
  /** The two endpoint Cities of the focused or pinned Destination ticket. */
  focusCities: ReadonlySet<CityId>;
  /** The most recently claimed Route, subtly haloed so nobody misses the last move. */
  lastClaim: RouteId | null;
  marks: TicketMark[];
  /** The colour of the train that hovers over the selected Route. Without it: the colour of `marks`. */
  myColor?: string;
  /** City label nodes, positioned here every time the camera moves. */
  labels: React.RefObject<Map<CityId, HTMLElement>>;
  /** The free part of the screen, not covered by panels: the camera fits the board into it. */
  freeRect: () => Rect;
  /** Active fixed camera view preset. */
  viewId: ViewId;
  /** Increment to force the camera back to `viewId` after manual orbiting. */
  resetKey: number;
  /** Changes when the panels around the Map change size, so the view fits again. */
  layoutKey?: string;
  /** A node to show frames per second and draw calls in, or null. */
  stats: React.RefObject<HTMLElement | null>;
  statsText: (fps: number, calls: number) => string;
  /** A train to run now, or null. */
  journey?: Journey | null;
  /** The front page: nobody plays, the camera drifts slowly, and nothing can be clicked. */
  attract?: boolean;
  /** Everything stands on the Board and it can be shown. */
  onReady?: (() => void) | undefined;
  /** Even with the fewest pixels this computer draws the 3D board too slowly. */
  onTooSlow?: (() => void) | undefined;
  /** This computer is slow: draw at most this many pixels for each CSS pixel. */
  onSharpness?: (most: number) => void;
  onRoute: (route: RouteId) => void;
  onHover: (route: RouteId | null, x: number, y: number) => void;
}

/** How long the camera takes from one view to another, in milliseconds. */
const GLIDE_MS = 620;
/** When nothing happens the Board still breathes, at this many frames per second. */
const AMBIENT_FPS = 30;
/** With the fewest pixels and still under this many frames per second for so long: too slow. */
const TOO_SLOW = { fps: 20, ms: 4000 };
const NUDGE_MS = 380;

interface BoardDebug {
  /** Which of the two boards this is. */
  kind: '3d' | 'photo';
  /** Where the middle Slot of a Track is on screen, in CSS pixels. */
  where(route: RouteId): { x: number; y: number } | null;
  /** How many Claim animations run now. */
  animating(): number;
  /** The Routes the Board lights now, and the claimed Routes. */
  lit(): RouteId[];
  claimed(): RouteId[];
  skip(): void;
  /** Draw calls and triangles of the last frame. */
  calls(): number;
  triangles(): number;
}
declare global {
  interface Window { __board?: BoardDebug }
}

const lessMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const calm = () => lessMotion.matches;

export function Board(props: BoardProps) {
  const { world, attract = false } = props;
  const { gl, size, invalidate } = useThree();
  const camera = useThree((s) => s.camera) as T.PerspectiveCamera;
  const latest = useRef(props);
  latest.current = props;

  const parts = useMemo(() => {
    const puffs = new Puffs();
    return { railway: new Railway(world.tracks), beacons: new Beacons(world.stations), drift: new Drift(), journey: new JourneyTrain(puffs), puffs };
  }, [world]);
  const { railway, beacons, drift, journey, puffs } = parts;

  const hover = useRef<RouteId | null>(null);
  const first = useRef(true);
  /** The Tracks and trains must be drawn again. */
  const dirty = useRef(true);
  const wasMoving = useRef(false);
  /** Draw at full speed until then. */
  const busyUntil = useRef(0);
  const nudgedAt = useRef(-Infinity);
  const smokedAt = useRef(0);
  const controls = useRef<OrbitControls | null>(null);
  const pose = useRef<CameraPose | null>(null);
  const whole = useRef<CameraPose | null>(null);
  const glide = useRef<{ from: CameraPose; to: CameraPose; started: number } | null>(null);
  const lastSize = useRef('');
  const lastView = useRef(new T.Matrix4());
  const viewMat = useMemo(() => new T.Matrix4(), []);
  const perf = useRef({ last: 0, count: 0, before: 0, from: Infinity, ms: 0, work: 0, frames: 0, slowMs: 0, told: false });
  /** The size of each City label. The browser tells it when it changes, so nothing here asks for the layout. */
  const labelSizes = useRef(new Map<Element, { w: number; h: number }>());
  const labelWatch = useMemo(() => new ResizeObserver((changes) => {
    for (const { target, borderBoxSize: [box] } of changes) labelSizes.current.set(target, { w: Math.ceil(box!.inlineSize) + 1, h: Math.ceil(box!.blockSize) + 1 });
    lastView.current.identity();
    invalidate();
  }), [invalidate]);
  useEffect(() => () => labelWatch.disconnect(), [labelWatch]);

  // After sleep the graphics card can forget what was drawn on it.
  useEffect(() => {
    const canvas = gl.domElement;
    const again = () => invalidate();
    canvas.addEventListener('webglcontextrestored', again);
    return () => canvas.removeEventListener('webglcontextrestored', again);
  }, [gl, invalidate]);

  // Files that do not arrive: Stage.tsx catches this and shows the Photo board for this visit.
  const [failed, setFailed] = useState<Error | null>(null);
  if (failed) throw failed;

  // Everything shows at once: without the Props the ground would wear shadows of nothing.
  useEffect(() => {
    let gone = false;
    Promise.all([loadGround(), loadModels([...world.models, ...WAGON_KINDS, 'track', 'sailboat', 'whale', 'cloud', 'balloon'])]).then(([ground, models]) => {
      if (gone) return;
      world.dress(ground, models);
      railway.useModels(models);
      drift.useModels(models);
      journey.useModels(models);
      dirty.current = true;
      // The first pictures are slow on every computer.
      perf.current.from = performance.now() + 1500;
      document.body.dataset.board = 'ready';
      latest.current.onReady?.();
      invalidate();
    }).catch((error: Error) => { if (!gone) setFailed(error); });
    return () => { gone = true; };
  }, [world, railway, drift, journey, invalidate]);

  // The Board draws only when something changes (frameloop "demand"). A slow
  // timer keeps the sea and the boats alive, and rests with a hidden tab.
  useEffect(() => {
    if (calm()) return;
    const timer = setInterval(() => { if (!document.hidden) invalidate(); }, 1000 / AMBIENT_FPS);
    return () => clearInterval(timer);
  }, [invalidate]);

  // Routes already claimed on load just stand there. New ones get the Claim animation.
  useEffect(() => {
    railway.claim(props.claims, performance.now(), first.current || attract || calm());
    first.current = false;
    dirty.current = true;
    invalidate();
  }, [props.claims, railway, attract, invalidate]);

  useEffect(() => {
    railway.onLand = (x, z, last) => {
      puffs.dust(x, z);
      sound.play('wagon');
      busyUntil.current = performance.now() + 700;
      if (last) {
        sound.play('whistle');
        const loco = railway.chimney(last);
        if (loco) puffs.steam(loco.x + Math.cos(loco.heading) * 0.3, loco.z + Math.sin(loco.heading) * 0.3);
        nudgedAt.current = performance.now();
        busyUntil.current += 700;
      }
    };
  }, [railway, puffs]);

  useEffect(() => {
    beacons.show(props.marks, props.focusCities);
    invalidate();
  }, [beacons, props.marks, props.focusCities, invalidate]);

  useEffect(() => {
    dirty.current = true;
    invalidate();
  }, [props.lit, props.selected, props.externalHover, props.colors, props.marks, props.path, props.focusCities, props.lastClaim, invalidate]);

  const journeyId = props.journey?.id;
  /** The last Journey that began. One from before this board is over. */
  const begun = useRef(journeyId);
  useEffect(() => {
    const run = latest.current.journey;
    if (!run || run.id === begun.current || calm()) return;
    begun.current = run.id;
    journey.start(journeyPoints(run.routes, world.tracks, world.stations), seatClay(run.color), performance.now());
    if (!latest.current.attract) sound.play('whistle');
    invalidate();
  }, [journeyId, journey, world, invalidate]);

  useEffect(() => {
    if (attract) return;
    const c = new OrbitControls(camera, gl.domElement);
    c.enableDamping = true;
    c.dampingFactor = 0.12;
    c.rotateSpeed = 0.45;
    c.zoomSpeed = 0.8;
    c.zoomToCursor = true;
    c.minPolarAngle = 0.05;
    c.maxPolarAngle = 1.08;
    c.minAzimuthAngle = -0.7;
    c.maxAzimuthAngle = 0.7;
    c.screenSpacePanning = false;
    // The left button moves the map, as on every online map; the right one turns it. One finger moves, two zoom and turn.
    c.mouseButtons = { LEFT: T.MOUSE.PAN, MIDDLE: T.MOUSE.DOLLY, RIGHT: T.MOUSE.ROTATE };
    c.touches = { ONE: T.TOUCH.PAN, TWO: T.TOUCH.DOLLY_ROTATE };
    // The Player's hand always wins over a glide.
    c.addEventListener('start', () => {
      if (glide.current) pose.current = readPose(camera, c, pose.current?.shiftX ?? 0, pose.current?.shiftY ?? 0);
      glide.current = null;
    });
    c.addEventListener('change', () => {
      if (whole.current && !glide.current) {
        const before = c.target.clone();
        keepOnMap(c.target, camera.position.distanceTo(c.target), whole.current);
        camera.position.add(c.target.clone().sub(before));
        nearPlane(camera, camera.position.distanceTo(c.target));
      }
      // Full speed while the Map moves, and `keepSpeed` watches it.
      busyUntil.current = Math.max(busyUntil.current, performance.now() + 200);
      invalidate();
    });
    controls.current = c;
    return () => {
      c.dispose();
      // The canvas has left the page by now, so the controls no longer find the page and leave this listener on it.
      // It would keep the whole board in memory.
      document.removeEventListener('keydown', (c as unknown as { _interceptControlDown: () => void })._interceptControlDown, { capture: true });
      controls.current = null;
    };
  }, [attract, camera, gl, invalidate]);

  const settle = (next: CameraPose) => {
    applyPose(camera, next, size.width, size.height);
    pose.current = next;
    const c = controls.current;
    if (c) { c.target.copy(next.target); c.update(); }
  };

  // Fit the chosen view into the free rectangle of the screen: at once on load
  // and when the window changes, in a glide when the Player asks for another view.
  useEffect(() => {
    if (attract) return;
    const free = latest.current.freeRect();
    const full = viewPose('full', size.width, size.height, free);
    whole.current = full;
    let next = props.viewId === 'full' ? full : viewPose(props.viewId, size.width, size.height, free);
    // On a tall phone the whole Map would be tiny. Open closer, and let the Player move it.
    if (props.resetKey === 0 && props.viewId === 'full' && free.right - free.left < free.bottom - free.top) next = { ...full, distance: full.distance / 1.95 };
    const c = controls.current;
    if (c) {
      c.minDistance = full.distance * 0.16;
      c.maxDistance = full.distance * 1.12;
    }
    const now = `${size.width}x${size.height}`;
    if (!pose.current || lastSize.current !== now || !c || calm()) {
      glide.current = null;
      settle(next);
    } else {
      glide.current = { from: readPose(camera, c, pose.current.shiftX, pose.current.shiftY), to: next, started: performance.now() };
    }
    lastSize.current = now;
    invalidate();
  }, [attract, camera, size.width, size.height, props.viewId, props.resetKey, props.layoutKey, world, invalidate]); // eslint-disable-line react-hooks/exhaustive-deps

  function skip(): void {
    railway.skip();
    if (glide.current) {
      settle(glide.current.to);
      glide.current = null;
    }
    dirty.current = true;
    invalidate();
  }

  // Pointer: hover lights a Route, a click or tap picks it, and any click skips the Claim animation.
  useEffect(() => {
    if (attract) return;
    const canvas = gl.domElement;
    const ray = new T.Raycaster();
    const pt = new T.Vector2();
    const plane = new T.Plane(new T.Vector3(0, 1, 0), -SLOT_TOP);
    const on = new T.Vector3();
    // Pick on the plane of the Slot tops: exact, and no Track can hide another.
    const hit = (e: PointerEvent): RouteId | null => {
      const r = canvas.getBoundingClientRect();
      pt.set((2 * (e.clientX - r.left)) / r.width - 1, 1 - (2 * (e.clientY - r.top)) / r.height);
      ray.setFromCamera(pt, camera);
      if (!ray.ray.intersectPlane(plane, on)) return null;
      // A finger is about 14 pixels wide on each side.
      const pixel = (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)) * camera.position.distanceTo(on)) / r.height;
      const pad = e.pointerType === 'touch' ? T.MathUtils.clamp(14 * pixel - 0.36, 0.2, 1) : 0;
      return slotAt(world.tracks, on.x, on.z, pad);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const route = e.buttons ? null : hit(e);
      canvas.style.cursor = route ? 'pointer' : e.buttons ? 'grabbing' : 'grab';
      if (route !== hover.current) {
        hover.current = route;
        dirty.current = true;
        invalidate();
      }
      latest.current.onHover(route, e.clientX, e.clientY);
    };
    let down = [0, 0];
    const start = (e: PointerEvent) => { down = [e.clientX, e.clientY]; };
    const end = (e: PointerEvent) => {
      const slop = e.pointerType === 'touch' ? 14 : 6;
      if (e.button !== 0 || Math.hypot(e.clientX - down[0]!, e.clientY - down[1]!) > slop) return;
      const route = hit(e);
      skip();
      if (route) latest.current.onRoute(route);
    };
    const leave = () => {
      hover.current = null;
      dirty.current = true;
      invalidate();
      latest.current.onHover(null, 0, 0);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') skip();
      }
    };
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerdown', start);
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointerleave', leave);
    window.addEventListener('keydown', key);
    return () => {
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerdown', start);
      canvas.removeEventListener('pointerup', end);
      canvas.removeEventListener('pointerleave', leave);
      window.removeEventListener('keydown', key);
    };
  }, [attract, camera, gl, world, size.width, size.height, invalidate]); // eslint-disable-line react-hooks/exhaustive-deps

  // Read-only handles for tools and tests: where a Track is on screen, and the draw calls.
  useEffect(() => {
    if (attract) return;
    const handles = window.__board = {
      kind: '3d' as const,
      where(route: RouteId) {
        const slots = world.tracks.get(route)?.slots;
        const mid = slots?.[Math.floor(slots.length / 2)];
        if (!mid) return null;
        const v = new T.Vector3(mid.x, SLOT_TOP, mid.z).project(camera);
        const r = gl.domElement.getBoundingClientRect();
        return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
      },
      animating: () => railway.running(performance.now()),
      lit: () => [...latest.current.lit],
      claimed: () => Object.keys(latest.current.claims),
      skip,
      calls: () => gl.info.render.calls,
      triangles: () => gl.info.render.triangles,
    };
    // The Photo board may have taken over already.
    return () => { if (window.__board === handles) delete window.__board; };
  }, [attract, camera, gl, world, railway]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame(() => {
    const p = latest.current;
    const now = performance.now();
    if (!calm() || clock.value === 0) clock.value = now / 1000;

    if (attract) applyPose(camera, cinematicPose(calm() ? 0 : clock.value, size.width, size.height), size.width, size.height);
    else if (glide.current) {
      const g = glide.current;
      const raw = Math.min(1, (now - g.started) / GLIDE_MS);
      const t = raw < 0.5 ? 4 * raw ** 3 : 1 - (2 - 2 * raw) ** 3 / 2;
      settle(mixPoses(g.from, g.to, t));
      if (raw >= 1) glide.current = null;
      invalidate();
    } else controls.current?.update();

    // The last wagon of a train shakes the Table a little.
    const since = now - nudgedAt.current;
    if (pose.current && since < NUDGE_MS + 50) {
      const push = since < NUDGE_MS ? 5 * Math.sin(since / 26) * (1 - since / NUDGE_MS) ** 2 : 0;
      shiftLens(camera, pose.current.shiftX, pose.current.shiftY + push, size.width, size.height);
    }

    const changed = dirty.current;
    if (changed) {
      railway.draw({
        claims: p.claims,
        colors: p.colors,
        lit: p.lit,
        selected: p.selected,
        hovered: hover.current ?? p.externalHover,
        path: p.path,
        lastClaim: p.lastClaim,
        myColor: p.myColor ?? p.marks[0]?.color ?? '#ffd23c',
      });
      dirty.current = false;
    }
    const falling = railway.running(now) > 0;
    // One more pass after the last animation ends puts every wagon exactly in its Slot.
    if (changed || falling || wasMoving.current || p.selected) railway.drawTrains(now);
    wasMoving.current = falling;
    const travelling = journey.update(now);

    if (!calm()) {
      drift.update(clock.value);
      // The train that was claimed last still has steam up.
      const last = p.lastClaim && p.claims[p.lastClaim] ? railway.chimney(p.lastClaim) : null;
      if (last && !falling && now - smokedAt.current > 480) {
        smokedAt.current = now;
        puffs.smoke(last.x + Math.cos(last.heading) * 0.3, RAIL_TOP + 1.15, last.z + Math.sin(last.heading) * 0.3, 0.17);
      }
    }
    puffs.update(now);
    if (travelling) busyUntil.current = now + 1600;
    const busy = falling || travelling || now < busyUntil.current;
    if (busy) invalidate();
    keepSpeed(now, busy || attract);

    camera.updateMatrixWorld();
    viewMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!attract && (changed || !viewMat.equals(lastView.current) || labelsStale(p.labels.current))) {
      lastView.current.copy(viewMat);
      setLabels(p);
    }

    const stats = perf.current;
    stats.count++;
    if (now - stats.last > 1000) {
      const el = p.stats.current;
      if (el) el.textContent = p.statsText(Math.round((stats.count * 1000) / (now - stats.last)), gl.info.render.calls);
      stats.count = 0;
      stats.last = now;
    }
  });

  /** On a slow computer: fewer pixels before fewer frames. Looks only at moments that want full speed. */
  function keepSpeed(now: number, busy: boolean): void {
    const s = perf.current;
    const took = s.before ? now - s.before : Infinity;
    s.before = busy ? now : 0;
    if (!busy || now < s.from || took > 5000) return;
    s.ms += took;
    // One long stop, when the computer did something else, says little.
    s.work += Math.min(took, 100);
    s.frames++;
    if (s.ms < 1000) return;
    const each = s.work / s.frames;
    const few = gl.getPixelRatio() <= 1;
    // The front page asks for fewer frames than a moving Map does.
    if (each > (attract ? 45 : 26) && !few) latest.current.onSharpness?.(Math.max(1, gl.getPixelRatio() - 0.25));
    s.slowMs = few && each > 1000 / TOO_SLOW.fps ? s.slowMs + s.ms : 0;
    if (s.slowMs > TOO_SLOW.ms && !s.told) { s.told = true; latest.current.onTooSlow?.(); }
    s.ms = s.work = s.frames = 0;
  }

  /** Moves the City labels. Only when the camera or the words changed. */
  function setLabels(p: BoardProps): void {
    const boxes: LabelBox[] = [];
    const anchor = new T.Vector3();
    const edge = new T.Vector3();
    let station = 7;
    for (const [city, at] of world.stations) {
      const el = p.labels.current?.get(city);
      if (!el) continue;
      const box = labelSizes.current.get(el);
      if (!box) { labelWatch.observe(el); continue; }
      anchor.set(at.x, LAND_TOP + 0.45, at.z).project(camera);
      edge.set(at.x + 0.6, LAND_TOP + 0.45, at.z).project(camera);
      station = Math.max(7, (Math.abs(edge.x - anchor.x) / 2) * size.width);
      const x = ((anchor.x + 1) / 2) * size.width;
      const y = ((1 - anchor.y) / 2) * size.height;
      const offscreen = x < 0 || x > size.width || y < 0 || y > size.height;
      if (offscreen) { el.style.visibility = 'hidden'; el.dataset.side = 'outside'; continue; }
      boxes.push({ id: city, x, y, ...box, first: p.focusCities.has(city) || p.marks.some((m) => m.city === city), now: el.dataset.side, el });
    }
    const bounds = size.width <= 900 ? p.freeRect() : undefined;
    const sights = world.sights.map((s) => {
      anchor.set(s.x - s.wide * 0.5, s.y + s.tall, s.z).project(camera);
      edge.set(s.x + s.wide * 0.5, s.y, s.z).project(camera);
      return { l: ((anchor.x + 1) / 2) * size.width, t: ((1 - anchor.y) / 2) * size.height, r: ((edge.x + 1) / 2) * size.width, b: ((1 - edge.y) / 2) * size.height };
    });
    for (const b of placeLabels(boxes, bounds, station, sights)) {
      b.el.style.visibility = b.hidden ? 'hidden' : '';
      b.el.style.transform = `translate(${Math.round(b.left)}px, ${Math.round(b.top)}px)`;
      b.el.dataset.side = b.side;
    }
  }

  return (
    <>
      <primitive object={world.group} />
      <primitive object={railway.group} />
      <primitive object={beacons.group} />
      <primitive object={drift.group} />
      <primitive object={journey.group} />
      <primitive object={puffs.mesh} />
    </>
  );
}

/** A label node that has not been placed yet (a new label, or new text). */
function labelsStale(labels: Map<CityId, HTMLElement> | null): boolean {
  if (!labels) return false;
  for (const el of labels.values()) if (el.dataset.side === undefined) return true;
  return false;
}
