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

/** A point of the land and where it is on screen, in CSS pixels. `unit` is the size of a Board unit there. */
export interface Place { x: number; z: number; left: number; top: number; unit: number }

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
  /** Even with the fewest pixels this computer draws the 3D board too slowly. True when the Photo board takes over. */
  onTooSlow?: (() => boolean) | undefined;
  /** Where the Player has moved the Map, so the Photo board can go on there. Null in a fixed view. */
  place?: React.RefObject<Place | null> | undefined;
  /** This computer is slow: draw at most this many pixels for each CSS pixel. */
  onSharpness?: (most: number) => void;
  onRoute: (route: RouteId) => void;
  onHover: (route: RouteId | null, x: number, y: number) => void;
}

/** How long the camera takes from one view to another, in milliseconds. */
const GLIDE_MS = 620;
/** When nothing happens the Board still breathes, at this many frames per second: boats and glints move less than a pixel each time. Smoke needs more, and light that runs or a train that waits the most. */
const AMBIENT_FPS = { sea: 15, smoke: 20, light: 30 };
/** A Map that moves with fewer frames per second than this feels slow. After `ms` of it the 3D board gives up pixels, and with the fewest pixels it gives up. */
const SLOW = { fps: 45, attractFps: 22, ms: 1500, sharpMs: 500 };
/** One whole picture in milliseconds. `quick` is never what makes the Map slow, `easy` leaves time to spare and is no reason to give up, and over `slow` nobody needs to see it move first. */
const PICTURE = { quick: 6, easy: 12, slow: 22 };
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
  const { gl, size, scene, invalidate } = useThree();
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
  const perf = useRef({ last: 0, count: 0, before: 0, from: Infinity, ms: 0, work: 0, frames: 0, slowMs: 0 });
  /** The Player has moved the camera by hand since the last fixed view. */
  const byHand = useRef(false);
  /** The City labels must find new places when the camera has come to rest. */
  const crowded = useRef(true);
  /** Where each label stands, seen from its Station, and the last style it got. */
  const places = useRef(new Map<CityId, { dx: number; dy: number; hidden: boolean; at: string }>());
  /** The size of each City label. The browser tells it when it changes, so nothing here asks for the layout. */
  const labelSizes = useRef(new Map<Element, { w: number; h: number }>());
  const labelWatch = useMemo(() => new ResizeObserver((changes) => {
    for (const { target, borderBoxSize: [box] } of changes) labelSizes.current.set(target, { w: Math.ceil(box!.inlineSize) + 1, h: Math.ceil(box!.blockSize) + 1 });
    crowded.current = true;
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
    // Until then only the City labels find their places.
    scene.visible = false;
    Promise.all([loadGround(), loadModels([...world.models, ...WAGON_KINDS, 'track', 'sailboat', 'whale', 'cloud', 'balloon'])]).then(async ([ground, models]) => {
      if (gone) return;
      world.dress(ground, models);
      railway.useModels(models);
      drift.useModels(models);
      journey.useModels(models);
      // The graphics card gets its programs ready beside the page. (`compileAsync` of three.js breaks when the Board leaves in the middle.)
      gl.compile(scene, camera);
      const compiled = () => gl.info.programs!.every((program) => (program as unknown as { isReady(): boolean }).isReady());
      for (let i = 0; i < 300 && !compiled(); i++) {
        await new Promise((later) => setTimeout(later, 10));
        if (gone) return;
      }
      scene.visible = true;
      dirty.current = true;
      invalidate();
      // The first picture takes long on every computer. Nobody sees it: the Board fades in after it.
      await new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn)));
      if (gone) return;
      let ms = pictureMs();
      // So slow that fewer pixels cannot help.
      const hopeless = () => ms > PICTURE.slow * gl.getPixelRatio() ** 2;
      if (hopeless()) {
        // Perhaps the graphics card was asleep, or the computer had other things to do.
        await new Promise((later) => setTimeout(later, 250));
        if (gone) return;
        ms = Math.min(ms, pictureMs());
        if (hopeless() && latest.current.onTooSlow?.()) return;
      }
      if (ms > PICTURE.easy) fewerPixels(ms);
      perf.current.from = performance.now() + 1000;
      document.body.dataset.board = 'ready';
      latest.current.onReady?.();
    }).catch((error: Error) => { if (!gone) setFailed(error); });
    return () => { gone = true; };
  }, [world, railway, drift, journey, gl, scene, camera, invalidate]);

  // The Board draws only when something changes (frameloop "demand"). After each frame a slow
  // timer asks for the next, so the sea and the boats live. In a hidden tab no frame comes, so it rests.
  const breath = useRef(0);
  useEffect(() => () => clearTimeout(breath.current), []);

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
    // Their names go first.
    crowded.current = true;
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
      byHand.current = true;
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
    byHand.current = false;
    if (props.place) props.place.current = null;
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
    const smoking = puffs.update(now);
    if (travelling) busyUntil.current = now + 1600;
    const busy = falling || travelling || now < busyUntil.current;
    if (busy) invalidate();
    keepSpeed(now, busy || attract);
    clearTimeout(breath.current);
    if (!busy && !calm()) {
      const { sea, smoke, light } = AMBIENT_FPS;
      const fps = attract || p.path.size > 0 || p.selected || p.focusCities.size > 0 ? light : smoking ? smoke : sea;
      // A little early: the frame itself waits for the screen.
      breath.current = window.setTimeout(invalidate, 1000 / fps - 9);
    }

    camera.updateMatrixWorld();
    viewMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!attract) {
      const moved = !viewMat.equals(lastView.current);
      lastView.current.copy(viewMat);
      // While the camera moves each name follows its Station. When it rests, the names look for better places: that takes too long for a frame of a drag.
      if (moved) { crowded.current = true; invalidate(); }
      else if (crowded.current || labelsStale(p.labels.current)) placeNames(p);
      if (moved) followNames(p);
      const target = controls.current?.target;
      if (moved && byHand.current && target && p.place) {
        const on = onScreen(target.x, LAND_TOP, target.z);
        p.place.current = { x: target.x, z: target.z, left: on.x, top: on.y, unit: onScreen(target.x + 1, LAND_TOP, target.z).x - on.x };
      }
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

  /** How long one picture takes, with the part of the graphics card. The quickest of a few: a hiccup only makes one longer. */
  function pictureMs(): number {
    const g = gl.getContext();
    let best = Infinity;
    for (let i = 0; i < 4 && best > PICTURE.quick && !(i > 0 && best > 100); i++) {
      const start = performance.now();
      gl.render(scene, camera);
      // Reading one pixel waits until the picture is finished.
      g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4));
      best = Math.min(best, performance.now() - start);
    }
    return best;
  }

  /** As sharp as this computer can draw in time. */
  function fewerPixels(ms: number): void {
    const now = gl.getPixelRatio();
    const fit = Math.floor(now * Math.sqrt(PICTURE.easy / ms) * 4) / 4;
    latest.current.onSharpness?.(Math.max(1, Math.min(now - 0.25, fit)));
  }

  /** Watches the moments that want full speed. A slow computer gets fewer pixels first, then the Photo board. */
  function keepSpeed(now: number, busy: boolean): void {
    const s = perf.current;
    const took = s.before ? now - s.before : 0;
    s.before = busy ? now : 0;
    // A hidden tab or a computer that slept says nothing.
    if (took === 0 || took > 1000 || now < s.from) return;
    s.ms += took;
    // One long stop, when the computer did something else, says little.
    s.work += Math.min(took, 100);
    s.frames++;
    if (s.ms < 500) return;
    s.slowMs = s.work / s.frames > 1000 / (attract ? SLOW.attractFps : SLOW.fps) ? s.slowMs + s.ms : 0;
    s.ms = s.work = s.frames = 0;
    const few = gl.getPixelRatio() <= 1;
    if (s.slowMs < (few ? SLOW.ms : SLOW.sharpMs)) return;
    s.slowMs = 0;
    const ms = pictureMs();
    // Then the screen itself shows few frames, as when a laptop saves its battery, or the processor is the slow part: the Photo board would be no faster.
    if (ms < (few ? PICTURE.easy : PICTURE.quick)) s.from = now + 10_000;
    else if (few) latest.current.onTooSlow?.();
    else fewerPixels(ms);
  }

  /** A point of the Board in CSS pixels. */
  const spot = useMemo(() => new T.Vector3(), []);
  const onScreen = (x: number, y: number, z: number) => {
    spot.set(x, y, z).project(camera);
    return { x: ((spot.x + 1) / 2) * size.width, y: ((1 - spot.y) / 2) * size.height };
  };

  /** Finds the best place for every City label. */
  function placeNames(p: BoardProps): void {
    crowded.current = false;
    const boxes: LabelBox[] = [];
    let station = 7;
    for (const [city, at] of world.stations) {
      const el = p.labels.current?.get(city);
      if (!el) continue;
      const box = labelSizes.current.get(el);
      if (!box) { labelWatch.observe(el); continue; }
      const on = onScreen(at.x, LAND_TOP + 0.45, at.z);
      station = Math.max(7, Math.abs(onScreen(at.x + 0.6, LAND_TOP + 0.45, at.z).x - on.x));
      boxes.push({ id: city, ...on, ...box, first: p.focusCities.has(city) || p.marks.some((m) => m.city === city), now: el.dataset.side, el });
    }
    const seen = (b: LabelBox) => b.x >= 0 && b.x <= size.width && b.y >= 0 && b.y <= size.height;
    const sights = world.sights.map((s) => {
      const from = onScreen(s.x - s.wide * 0.5, s.y + s.tall, s.z);
      const to = onScreen(s.x + s.wide * 0.5, s.y, s.z);
      return { l: from.x, t: from.y, r: to.x, b: to.y };
    });
    const placed = [
      ...placeLabels(boxes.filter(seen), size.width <= 900 ? p.freeRect() : undefined, station, sights),
      // Those outside have a place too, for when the camera moves.
      ...placeLabels(boxes.filter((b) => !seen(b)), undefined, station),
    ];
    for (const b of placed) {
      places.current.set(b.id, { dx: b.left - b.x, dy: b.top - b.y, hidden: b.hidden, at: '' });
      if (b.el.dataset.side !== b.side) b.el.dataset.side = b.side;
    }
    followNames(p);
  }

  /** Keeps every City label at its Station. */
  function followNames(p: BoardProps): void {
    for (const [city, place] of places.current) {
      const el = p.labels.current?.get(city);
      const at = world.stations.get(city);
      if (!el || !at) continue;
      const { x, y } = onScreen(at.x, LAND_TOP + 0.45, at.z);
      const show = !place.hidden && x >= 0 && x <= size.width && y >= 0 && y <= size.height;
      const to = show ? `translate(${Math.round(x + place.dx)}px, ${Math.round(y + place.dy)}px)` : 'hidden';
      if (place.at === to) continue;
      place.at = to;
      el.style.visibility = show ? '' : 'hidden';
      if (show) el.style.transform = to;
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
