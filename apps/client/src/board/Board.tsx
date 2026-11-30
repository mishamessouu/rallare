// The 3D Board: draws the World, lights the Routes the server says are
// legal, drops clay Wagons on claimed Routes, and turns a click on a Track
// into a Route choice. React state never changes per frame: animation runs in
// useFrame and writes to instance buffers and DOM nodes through refs.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { CityId, PlayerId, RouteId } from '@rallare/engine';
import { LAND_TOP } from './content.js';
import { placeLabels, type LabelBox } from './labels.js';
import { matrixOf, SLOT_TOP, slotAt, type World } from './world.js';

export interface Rect { left: number; top: number; right: number; bottom: number }

export interface TicketMark { city: CityId; color: string }

export interface BoardProps {
  world: World;
  claims: Record<RouteId, PlayerId>;
  colors: Record<PlayerId, string>;
  /** Lit routes: the Routes the server says this Player can claim now. */
  lit: ReadonlySet<RouteId>;
  selected: RouteId | null;
  /** The Routes a Player still needs for the Destination ticket they point at: the Ticket path. */
  path: ReadonlySet<RouteId>;
  pathColor: string;
  marks: TicketMark[];
  /** City label nodes, positioned here every time the camera moves. */
  labels: React.RefObject<Map<CityId, HTMLElement>>;
  /** The free part of the screen, not covered by panels: the camera fits the board into it. */
  freeRect: () => Rect;
  /** Change it to put the camera back to the default view. */
  resetKey: number;
  /** A node to show frames per second and draw calls in, or null. */
  stats: React.RefObject<HTMLElement | null>;
  statsText: (fps: number, calls: number) => string;
  onRoute: (route: RouteId) => void;
  onHover: (route: RouteId | null, x: number, y: number) => void;
}

/** Claim animation timing, in milliseconds. */
const DROP = { perSlot: 130, fall: 420, height: 2.6 };
/** The longest Claim animation: six Slots. */
const DROP_TOTAL = 6 * DROP.perSlot + DROP.fall;
const LIT = new T.Color('#fff4c8');
const HOVER = new T.Color('#ffffff');
const SHADE = new T.Color('#1d1410');
const VIEW = new T.Vector3(0, 51, 39).normalize();
const TARGET = new T.Vector3(0, -0.6, 1);

interface BoardDebug {
  /** Where the middle Slot of a Track is on screen, in CSS pixels. */
  where(route: RouteId): { x: number; y: number } | null;
  /** How many Claim animations run now. */
  animating(): number;
  /** The Routes the Board lights now, and the claimed Routes. */
  lit(): RouteId[];
  claimed(): RouteId[];
  skip(): void;
  /** Draw calls of the last frame. */
  calls(): number;
}
declare global {
  interface Window { __board?: BoardDebug }
}

export function Board(props: BoardProps) {
  const { world } = props;
  const { camera, gl, size, invalidate } = useThree();
  const latest = useRef(props);
  latest.current = props;
  const hover = useRef<RouteId | null>(null);
  const claimedAt = useRef(new Map<RouteId, number>());
  const first = useRef(true);
  const dirty = useRef(true);
  const controls = useRef<OrbitControls | null>(null);
  const lastView = useRef(new T.Matrix4());
  const perf = useRef({ last: 0, count: 0 });
  const wasAnimating = useRef(false);
  const view = useMemo(() => new T.Matrix4(), []);

  // Start the Claim animation for Routes claimed since the last state. Routes already claimed on load just stand there.
  useEffect(() => {
    const now = performance.now();
    for (const route of Object.keys(props.claims)) {
      if (!claimedAt.current.has(route)) claimedAt.current.set(route, first.current ? -Infinity : now);
    }
    for (const route of [...claimedAt.current.keys()]) if (!props.claims[route]) claimedAt.current.delete(route);
    first.current = false;
    dirty.current = true;
    invalidate();
  }, [props.claims, invalidate]);

  useEffect(() => { dirty.current = true; invalidate(); }, [props.lit, props.selected, props.colors, props.marks, props.path, props.pathColor, invalidate]);

  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.enableDamping = true;
    c.minPolarAngle = 0.08;
    c.maxPolarAngle = 1.05;
    c.screenSpacePanning = true;
    // The Board draws only when something changes (frameloop "demand"). Moving the camera is a change.
    c.addEventListener('change', () => invalidate());
    controls.current = c;
    return () => c.dispose();
  }, [camera, gl, invalidate]);

  // Fit the whole board into the free part of the screen: the default camera.
  useEffect(() => {
    const cam = camera as T.OrthographicCamera;
    const free = latest.current.freeRect();
    fitCamera(cam, world.bounds, size.width, size.height, free);
    const c = controls.current;
    if (c) {
      c.target.copy(TARGET);
      c.minZoom = cam.zoom * 0.75;
      c.maxZoom = cam.zoom * 5;
      c.update();
    }
    invalidate();
  }, [camera, size.width, size.height, props.resetKey, world, invalidate]);

  // Pointer: hover lights a Route, a click picks it, and any click skips the Claim animation.
  useEffect(() => {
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
      return ray.ray.intersectPlane(plane, on) ? slotAt(world.tracks, on.x, on.z) : null;
    };
    const move = (e: PointerEvent) => {
      const route = hit(e);
      canvas.style.cursor = route ? 'pointer' : 'grab';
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
      if (Math.hypot(e.clientX - down[0]!, e.clientY - down[1]!) > 6) return;
      skip();
      const route = hit(e);
      if (route) latest.current.onRoute(route);
    };
    const leave = () => {
      hover.current = null;
      dirty.current = true;
      invalidate();
      latest.current.onHover(null, 0, 0);
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === ' ') skip(); };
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
  }, [camera, gl, world, invalidate]);

  function skip(): void {
    for (const [route, at] of claimedAt.current) if (at > -Infinity) claimedAt.current.set(route, -Infinity);
    dirty.current = true;
    invalidate();
  }

  /** Claim animations still running now. */
  function running(now: number): number {
    let n = 0;
    for (const at of claimedAt.current.values()) if (now - at < DROP_TOTAL) n++;
    return n;
  }

  // Read-only handles for tools and tests: where a Track is on screen, and the draw calls.
  useEffect(() => {
    window.__board = {
      where(route) {
        const slots = world.tracks.get(route)?.slots;
        const mid = slots?.[Math.floor(slots.length / 2)];
        if (!mid) return null;
        const v = new T.Vector3(mid.x, SLOT_TOP, mid.z).project(camera);
        const r = gl.domElement.getBoundingClientRect();
        return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
      },
      animating: () => running(performance.now()),
      lit: () => [...latest.current.lit],
      claimed: () => Object.keys(latest.current.claims),
      skip,
      calls: () => gl.info.render.calls,
    };
    return () => { delete window.__board; };
  }, [camera, gl, world]);

  const color = useMemo(() => new T.Color(), []);
  const base = useMemo(() => new T.Color(), []);
  const owner = useMemo(() => new T.Color(), []);
  const roof = useMemo(() => new T.Color(), []);
  const pathColor = useMemo(() => new T.Color(), []);

  useFrame(() => {
    controls.current?.update();
    const p = latest.current;
    const now = performance.now();
    const changed = dirty.current;
    const animating = running(now) > 0;
    // Ask for the next frame while Wagons fall. Otherwise the Board sleeps until the next change.
    if (animating) invalidate();

    if (dirty.current) {
      // Lit routes stand a little higher and brighter; the one under the pointer or chosen, more so.
      const tops = world.slotTops;
      tops.pieces.forEach((piece, i) => {
        const route = world.slotRoutes[i]!;
        base.set(piece.color);
        let lift = 0;
        if (route === p.selected) { base.lerp(LIT, 0.65); lift = 0.18; }
        else if (p.path.has(route)) { base.lerp(pathColor.set(p.pathColor), 0.85); lift = 0.24; }
        else if (p.lit.has(route)) {
          const strong = route === hover.current;
          base.lerp(LIT, strong ? 0.7 : 0.3);
          lift = strong ? 0.18 : 0.08;
        } else if (route === hover.current && !p.claims[route]) base.lerp(HOVER, 0.25);
        tops.mesh.setColorAt(i, base);
        tops.mesh.setMatrixAt(i, matrixOf(piece, lift));
      });
      tops.mesh.instanceMatrix.needsUpdate = true;
      if (tops.mesh.instanceColor) tops.mesh.instanceColor.needsUpdate = true;
    }

    // One more pass after the last animation ends puts every Wagon exactly in its Slot.
    if (changed || animating || wasAnimating.current) {
      for (const batch of world.wagons) {
        batch.pieces.forEach((piece, i) => {
          const holder = p.claims[piece.route];
          const at = claimedAt.current.get(piece.route);
          if (!holder || at === undefined) {
            batch.mesh.setMatrixAt(i, matrixOf(piece, 0, 0));
            return;
          }
          const t = (now - at - piece.slot * DROP.perSlot) / DROP.fall;
          if (t < 0) {
            batch.mesh.setMatrixAt(i, matrixOf(piece, 0, 0));
            return;
          }
          // Fall, then a small clay bounce.
          const u = Math.min(1, t);
          const lift = u < 0.7 ? DROP.height * (1 - (u / 0.7) ** 2) : 0.18 * Math.sin(((u - 0.7) / 0.3) * Math.PI);
          batch.mesh.setMatrixAt(i, matrixOf(piece, lift));
          if (piece.color === 'owner' || piece.color === 'roof') {
            owner.set(p.colors[holder] ?? '#888888');
            // The roof is what the camera sees: the owner's colour, full. The body is a shade darker.
            if (piece.color === 'roof') color.copy(owner);
            else color.copy(roof.copy(owner).lerp(SHADE, 0.22));
            batch.mesh.setColorAt(i, color);
          }
        });
        batch.mesh.instanceMatrix.needsUpdate = true;
        if (batch.mesh.instanceColor) batch.mesh.instanceColor.needsUpdate = true;
      }
    }
    dirty.current = false;
    wasAnimating.current = animating;

    // Move the City labels only when the camera moved.
    camera.updateMatrixWorld();
    view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (changed || !view.equals(lastView.current) || labelsStale(p.labels.current)) {
      lastView.current.copy(view);
      const boxes: LabelBox[] = [];
      const anchor = new T.Vector3();
      for (const [city, at] of world.stations) {
        const el = p.labels.current?.get(city);
        if (!el) continue;
        anchor.set(at.x, LAND_TOP + 0.9, at.z).project(camera);
        const x = ((anchor.x + 1) / 2) * size.width;
        const y = ((1 - anchor.y) / 2) * size.height;
        // offsetWidth rounds; one pixel more keeps fractional widths from touching.
        boxes.push({ id: city, x, y, w: el.offsetWidth + 1, h: el.offsetHeight + 1, el });
      }
      for (const b of placeLabels(boxes)) {
        b.el.style.transform = `translate(${Math.round(b.left)}px, ${Math.round(b.top)}px)`;
        b.el.dataset.side = b.side;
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

  return (
    <>
      <hemisphereLight args={['#fff1de', '#b29279', 1.25]} />
      <directionalLight
        castShadow
        position={[-19, 38, 12]}
        color="#ffead1"
        intensity={1.85}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-far={100}
        shadow-camera-left={-38}
        shadow-camera-right={38}
        shadow-camera-top={28}
        shadow-camera-bottom={-28}
        shadow-normalBias={0.055}
        shadow-bias={-0.0003}
      />
      <directionalLight position={[13, 8, -15]} color="#fff8c9" intensity={0.7} />
      <primitive object={world.group} />
      {props.marks.map((m) => <Flag key={m.city} at={world.stations.get(m.city)} color={m.color} />)}
    </>
  );
}

/** A label node that has not been placed yet (a new label, or new text). */
function labelsStale(labels: Map<CityId, HTMLElement> | null): boolean {
  if (!labels) return false;
  for (const el of labels.values()) if (el.dataset.side === undefined) return true;
  return false;
}

/** A small pennant in the Player's colour on a Station that one of their Destination tickets names. */
function Flag({ at, color }: { at: { x: number; z: number } | undefined; color: string }) {
  if (!at) return null;
  return (
    <group position={[at.x + 0.42, LAND_TOP, at.z - 0.42]}>
      <mesh castShadow position={[0, 0.8, 0]}>
        <cylinderGeometry args={[0.035, 0.035, 1.6, 6]} />
        <meshStandardMaterial color="#6d4c33" roughness={0.7} />
      </mesh>
      <mesh castShadow position={[0.27, 1.38, 0]}>
        <boxGeometry args={[0.5, 0.36, 0.06]} />
        <meshStandardMaterial color={color} roughness={0.6} />
      </mesh>
    </group>
  );
}

/**
 * Point the camera at the board from the default angle and zoom so the whole
 * board fills the free rectangle. The view offset moves the picture into
 * that rectangle without moving the camera, so orbiting still turns around
 * the board's centre.
 */
function fitCamera(cam: T.OrthographicCamera, bounds: T.Box3, width: number, height: number, free: Rect): void {
  cam.position.copy(TARGET).addScaledVector(VIEW, 60);
  cam.up.set(0, 1, 0);
  cam.lookAt(TARGET);
  cam.zoom = 1;
  cam.clearViewOffset();
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
  const v = new T.Vector3();
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
    v.set(x, y, z).project(cam);
    const px = ((v.x + 1) / 2) * width;
    const py = ((1 - v.y) / 2) * height;
    minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py);
  }
  const freeW = Math.max(100, free.right - free.left);
  const freeH = Math.max(100, free.bottom - free.top);
  const zoom = Math.min(freeW / (maxX - minX), freeH / (maxY - minY)) * 0.98;
  const cx = width / 2 + ((minX + maxX) / 2 - width / 2) * zoom;
  const cy = height / 2 + ((minY + maxY) / 2 - height / 2) * zoom;
  const shiftX = (free.left + free.right) / 2 - cx;
  const shiftY = (free.top + free.bottom) / 2 - cy;
  cam.zoom = zoom;
  cam.setViewOffset(width, height, -shiftX, -shiftY, width, height);
  cam.updateProjectionMatrix();
}
