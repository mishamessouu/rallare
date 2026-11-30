// The 3D Board: draws the World, lights the Routes the server says are
// legal, highlights the active Ticket path with unlit glowing beacons and
// endpoint Station rings, drops clay Wagons on claimed Routes, provides five
// fixed camera views, and turns a click on a Track into a Route choice.
// React state never changes per frame: animation runs in useFrame and writes
// to instance buffers and DOM nodes through refs.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { CityId, PlayerId, RouteId } from '@rallare/engine';
import { LAND_TOP } from './content.js';
import { placeLabels, type LabelBox } from './labels.js';
import { createStudioEnvironment } from './materials.js';
import { VIEWS, type ViewId } from './views.js';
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
  /** Optional Route hovered in the HUD (e.g. the Claimable routes list). */
  externalHover: RouteId | null;
  /** The Routes a Player still needs for the Destination ticket they point at: the Ticket path. */
  path: ReadonlySet<RouteId>;
  /** The two endpoint Cities of the focused or pinned Destination ticket. */
  focusCities: ReadonlySet<CityId>;
  /** The most recently claimed Route, subtly haloed so nobody misses the last move. */
  lastClaim: RouteId | null;
  marks: TicketMark[];
  /** City label nodes, positioned here every time the camera moves. */
  labels: React.RefObject<Map<CityId, HTMLElement>>;
  /** The free part of the screen, not covered by panels: the camera fits the board into it. */
  freeRect: () => Rect;
  /** Active fixed camera view preset. */
  viewId: ViewId;
  /** Increment to force the camera back to `viewId` after manual orbiting. */
  resetKey: number;
  /** Changes when HUD chrome resizes (e.g. mobile drawer open/close) so the view refits cleanly. */
  layoutKey?: string;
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
/** Smooth camera glide duration when switching fixed views. */
const GLIDE_MS = 260;

const LIT_TOP = new T.Color('#fff4c8');
const HOVER_TOP = new T.Color('#ffffff');
const DIM_TOP = new T.Color('#9ea796');

const HALO_LIT = new T.Color('#ffd024');
const HALO_SELECTED = new T.Color('#ffffff');
const HALO_PATH = new T.Color('#ffb81c');
const HALO_LAST = new T.Color('#fff2c2');
const BEACON_PATH = new T.Color('#ffdf3d');
const BEACON_ACTIVE = new T.Color('#ffffff');

interface CameraPose {
  pos: T.Vector3;
  target: T.Vector3;
  zoom: number;
  shiftX: number;
  shiftY: number;
}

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
  const { camera, gl, scene, size, invalidate } = useThree();
  const latest = useRef(props);
  latest.current = props;

  // Mount procedural studio IBL environment so clay, water, brass, and steel rails catch warm sheen.
  useEffect(() => {
    const env = createStudioEnvironment(gl);
    scene.environment = env;
    scene.environmentIntensity = 0.48;
    invalidate();
    return () => {
      if (scene.environment === env) scene.environment = null;
      env.dispose();
    };
  }, [gl, scene, invalidate]);
  const hover = useRef<RouteId | null>(null);
  const claimedAt = useRef(new Map<RouteId, number>());
  const first = useRef(true);
  const dirty = useRef(true);
  const controls = useRef<OrbitControls | null>(null);
  const lastView = useRef(new T.Matrix4());
  const perf = useRef({ last: 0, count: 0 });
  const wasAnimating = useRef(false);
  const viewMat = useMemo(() => new T.Matrix4(), []);
  const pose = useRef<CameraPose | null>(null);
  const glide = useRef<{ from: CameraPose; to: CameraPose; started: number } | null>(null);
  const mounted = useRef(false);
  const lastSize = useRef({ w: 0, h: 0 });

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

  useEffect(() => {
    dirty.current = true;
    invalidate();
  }, [props.lit, props.selected, props.externalHover, props.colors, props.marks, props.path, props.focusCities, props.lastClaim, invalidate]);

  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.enableDamping = true;
    c.minPolarAngle = 0.06;
    c.maxPolarAngle = 1.08;
    c.screenSpacePanning = true;
    // On touch screens (phones & tablets), one finger pans the map and two fingers pinch-zoom/tilt.
    c.touches = { ONE: T.TOUCH.PAN, TWO: T.TOUCH.DOLLY_ROTATE };
    // User dragging cancels any view glide immediately so manual control always wins.
    c.addEventListener('start', () => { glide.current = null; });
    // The Board draws only when something changes (frameloop "demand"). Moving the camera is a change.
    c.addEventListener('change', () => invalidate());
    controls.current = c;
    return () => c.dispose();
  }, [camera, gl, invalidate]);

  // Fit the active fixed view preset into the free rectangle of the screen.
  useEffect(() => {
    const cam = camera as T.OrthographicCamera;
    const free = latest.current.freeRect();
    const portraitOpening = props.resetKey === 0 && props.viewId === 'full' && free.right - free.left < free.bottom - free.top;
    const targetPose = computeViewPose(cam, props.viewId, size.width, size.height, free, portraitOpening);
    const fullPose = props.viewId === 'full' && !portraitOpening ? targetPose : computeViewPose(cam, 'full', size.width, size.height, free);
    const c = controls.current;
    if (c) {
      c.minZoom = fullPose.zoom * 0.72;
      c.maxZoom = fullPose.zoom * 6.5;
    }
    // Instant snap on first mount or viewport resize; smooth glide when switching views.
    const resized = pose.current !== null && (lastSize.current.w !== size.width || lastSize.current.h !== size.height);
    lastSize.current = { w: size.width, h: size.height };
    if (!mounted.current || !pose.current || resized) {
      applyPose(cam, c, targetPose, size.width, size.height);
      pose.current = clonePose(targetPose);
      glide.current = null;
      mounted.current = true;
    } else {
      const current: CameraPose = {
        pos: cam.position.clone(),
        target: c ? c.target.clone() : pose.current.target.clone(),
        zoom: cam.zoom,
        shiftX: pose.current.shiftX,
        shiftY: pose.current.shiftY,
      };
      glide.current = { from: current, to: targetPose, started: performance.now() };
    }
    invalidate();
  }, [camera, size.width, size.height, props.viewId, props.resetKey, props.layoutKey, world, invalidate]);

  // Pointer: hover lights a Route, a click/tap picks it, and any click skips the Claim animation.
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
      const zoom = (camera as T.OrthographicCamera).zoom;
      const pad = e.pointerType === 'touch' ? Math.min(1.0, Math.max(0.24, 14 / zoom - 0.36)) : 0;
      return ray.ray.intersectPlane(plane, on) ? slotAt(world.tracks, on.x, on.z, pad) : null;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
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
      const slop = e.pointerType === 'touch' ? 14 : 6;
      if (Math.hypot(e.clientX - down[0]!, e.clientY - down[1]!) > slop) return;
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
  }, [camera, gl, world, invalidate]);

  function skip(): void {
    for (const [route, at] of claimedAt.current) if (at > -Infinity) claimedAt.current.set(route, -Infinity);
    if (glide.current) {
      const target = glide.current.to;
      applyPose(camera as T.OrthographicCamera, controls.current, target, size.width, size.height);
      pose.current = clonePose(target);
      glide.current = null;
    }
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

  const lerpPos = useMemo(() => new T.Vector3(), []);
  const lerpTarget = useMemo(() => new T.Vector3(), []);

  useFrame(() => {
    const p = latest.current;
    const now = performance.now();

    // Smooth camera view transition.
    if (glide.current) {
      const g = glide.current;
      const raw = Math.min(1, (now - g.started) / GLIDE_MS);
      const t = 1 - (1 - raw) ** 3;
      lerpPos.lerpVectors(g.from.pos, g.to.pos, t);
      lerpTarget.lerpVectors(g.from.target, g.to.target, t);
      const next: CameraPose = {
        pos: lerpPos,
        target: lerpTarget,
        zoom: g.from.zoom + (g.to.zoom - g.from.zoom) * t,
        shiftX: g.from.shiftX + (g.to.shiftX - g.from.shiftX) * t,
        shiftY: g.from.shiftY + (g.to.shiftY - g.from.shiftY) * t,
      };
      applyPose(camera as T.OrthographicCamera, controls.current, next, size.width, size.height);
      pose.current = clonePose(next);
      if (raw >= 1) glide.current = null;
      else invalidate();
    } else {
      controls.current?.update();
    }

    const changed = dirty.current;
    const animating = running(now) > 0;
    // Ask for the next frame while Wagons fall. Otherwise the Board sleeps until the next change.
    if (animating) invalidate();

    if (dirty.current) {
      const activeHover = hover.current ?? p.externalHover;
      const focusingPath = p.path.size > 0;
      const tops = world.slotTops;
      const halos = world.slotHalos;
      const beacons = world.pathBeacons;

      tops.pieces.forEach((piece, i) => {
        const route = world.slotRoutes[i]!;
        const claimed = Boolean(p.claims[route]);
        const isSelected = route === p.selected;
        const isHovered = route === activeHover;
        const isPath = p.path.has(route);
        const isLit = p.lit.has(route);
        const isLast = route === p.lastClaim && claimed;

        base.set(piece.color);
        let lift = 0;
        let haloScale = 0;
        let haloLift = 0;
        let haloCol: T.Color = HALO_LIT;
        let beaconScale = 0;
        let beaconCol: T.Color = BEACON_PATH;

        if (isSelected) {
          base.lerp(LIT_TOP, 0.22);
          lift = 0.2;
          haloScale = 1.08;
          haloLift = 0.16;
          haloCol = HALO_SELECTED;
          beaconScale = 1.02;
          beaconCol = BEACON_ACTIVE;
        } else if (isPath) {
          // Ticket path leaps off the board with a high-contrast golden halo + elevated unlit beacon.
          base.lerp(BEACON_PATH, 0.28);
          lift = 0.22;
          haloScale = 1.1;
          haloLift = 0.16;
          haloCol = HALO_PATH;
          beaconScale = 1.0;
          beaconCol = BEACON_PATH;
        } else if (isLit) {
          // Keep the Slot's true Route colour 100% pure (never washed out) with a crisp per-slot golden outline.
          if (isHovered) base.lerp(LIT_TOP, 0.22);
          lift = isHovered ? 0.18 : 0.08;
          haloScale = isHovered ? 1.09 : 1.0;
          haloLift = isHovered ? 0.15 : 0.06;
          haloCol = isHovered ? HALO_SELECTED : HALO_LIT;
          if (isHovered) {
            beaconScale = 0.96;
            beaconCol = BEACON_ACTIVE;
          }
        } else if (isHovered && !claimed) {
          base.lerp(HOVER_TOP, 0.22);
          lift = 0.06;
          haloScale = 0.98;
          haloLift = 0.04;
          haloCol = HALO_LAST;
        } else if (isLast && !focusingPath) {
          haloScale = 1.02;
          haloLift = 0.04;
          haloCol = HALO_LAST;
        } else if (focusingPath && !claimed) {
          // Gently mute unrelated unclaimed tracks so the focused Ticket path stands out clearly.
          base.lerp(DIM_TOP, 0.48);
        }

        tops.mesh.setColorAt(i, base);
        tops.mesh.setMatrixAt(i, matrixOf(piece, lift));

        const haloPiece = halos.pieces[i]!;
        halos.mesh.setMatrixAt(i, matrixOf(haloPiece, haloLift, haloScale));
        if (haloScale > 0) halos.mesh.setColorAt(i, haloCol);

        const beaconPiece = beacons.pieces[i]!;
        beacons.mesh.setMatrixAt(i, matrixOf(beaconPiece, lift * 0.5, beaconScale));
        if (beaconScale > 0) beacons.mesh.setColorAt(i, beaconCol);
      });

      tops.mesh.instanceMatrix.needsUpdate = true;
      if (tops.mesh.instanceColor) tops.mesh.instanceColor.needsUpdate = true;
      halos.mesh.instanceMatrix.needsUpdate = true;
      if (halos.mesh.instanceColor) halos.mesh.instanceColor.needsUpdate = true;
      beacons.mesh.instanceMatrix.needsUpdate = true;
      if (beacons.mesh.instanceColor) beacons.mesh.instanceColor.needsUpdate = true;
    }

    // One more pass after the last animation ends puts every Wagon exactly in its Slot.
    if (changed || animating || wasAnimating.current) {
      for (const batch of world.wagons) {
        let visible = 0;
        batch.pieces.forEach((piece) => {
          const holder = p.claims[piece.route];
          const at = claimedAt.current.get(piece.route);
          if (!holder || at === undefined) {
            return;
          }
          const t = (now - at - piece.slot * DROP.perSlot) / DROP.fall;
          if (t < 0) {
            return;
          }
          // Fall, then a small clay bounce.
          const u = Math.min(1, t);
          const lift = u < 0.7 ? DROP.height * (1 - (u / 0.7) ** 2) : 0.18 * Math.sin(((u - 0.7) / 0.3) * Math.PI);
          batch.mesh.setMatrixAt(visible, matrixOf(piece, lift));
          if (piece.color === 'owner' || piece.color === 'roof') {
            owner.set(p.colors[holder] ?? '#888888');
            // The roof is what the camera sees: the owner's colour, full. The body is a shade darker.
            color.copy(owner).offsetHSL(0, 0.16, piece.color === 'roof' ? 0.14 : 0.055);
          } else {
            color.set(piece.color);
          }
          batch.mesh.setColorAt(visible++, color);
        });
        batch.mesh.count = visible;
        batch.mesh.instanceMatrix.needsUpdate = true;
        if (batch.mesh.instanceColor) batch.mesh.instanceColor.needsUpdate = true;
      }
    }
    dirty.current = false;
    wasAnimating.current = animating;

    // Move the City labels only when the camera moved.
    camera.updateMatrixWorld();
    viewMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (changed || !viewMat.equals(lastView.current) || labelsStale(p.labels.current)) {
      lastView.current.copy(viewMat);
      const boxes: LabelBox[] = [];
      const anchor = new T.Vector3();
      for (const [city, at] of world.stations) {
        const el = p.labels.current?.get(city);
        if (!el) continue;
        anchor.set(at.x, LAND_TOP + 0.9, at.z).project(camera);
        const x = ((anchor.x + 1) / 2) * size.width;
        const y = ((1 - anchor.y) / 2) * size.height;
        const offscreen = x < 0 || x > size.width || y < 0 || y > size.height;
        el.style.visibility = offscreen ? 'hidden' : '';
        if (offscreen) { el.dataset.side = 'outside'; continue; }
        // offsetWidth rounds; one pixel more keeps fractional widths from touching.
        boxes.push({ id: city, x, y, w: el.offsetWidth + 1, h: el.offsetHeight + 1, el });
      }
      const bounds = size.width <= 900 ? p.freeRect() : undefined;
      for (const b of placeLabels(boxes, bounds)) {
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
      <hemisphereLight args={['#cfe8ff', '#876042', 0.58]} />
      <directionalLight
        castShadow
        position={[-29, 28, 12]}
        color="#ffefd0"
        intensity={1.78}
        shadow-mapSize={[2048, 2048]}
        shadow-radius={3}
        shadow-camera-far={110}
        shadow-camera-left={-38}
        shadow-camera-right={38}
        shadow-camera-top={28}
        shadow-camera-bottom={-28}
        shadow-normalBias={0.045}
        shadow-bias={-0.00025}
      />
      <directionalLight position={[22, 16, -20]} color="#ffe09e" intensity={0.37} />
      <primitive object={world.group} />
      {props.marks.map((m) => <Flag key={m.city} at={world.stations.get(m.city)} color={m.color} />)}
      {[...props.focusCities].map((city) => <BeaconRing key={`ring-${city}`} at={world.stations.get(city)} />)}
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
      <mesh castShadow position={[0, 0.85, 0]}>
        <cylinderGeometry args={[0.04, 0.04, 1.7, 6]} />
        <meshStandardMaterial color="#6d4c33" roughness={0.7} />
      </mesh>
      <mesh castShadow position={[0.3, 1.45, 0]}>
        <boxGeometry args={[0.56, 0.38, 0.06]} />
        <meshStandardMaterial color={color} roughness={0.55} />
      </mesh>
    </group>
  );
}

/** High-contrast unlit golden beacon ring around a focused Destination ticket's endpoint Station. */
function BeaconRing({ at }: { at: { x: number; z: number } | undefined }) {
  if (!at) return null;
  return (
    <group position={[at.x, LAND_TOP + 0.28, at.z]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh>
        <ringGeometry args={[0.78, 1.24, 24]} />
        <meshBasicMaterial color="#ffd838" side={T.DoubleSide} />
      </mesh>
      <mesh position={[0, 0, 0.02]}>
        <ringGeometry args={[0.62, 0.84, 24]} />
        <meshBasicMaterial color="#ffffff" side={T.DoubleSide} />
      </mesh>
    </group>
  );
}

function clonePose(p: CameraPose): CameraPose {
  return { pos: p.pos.clone(), target: p.target.clone(), zoom: p.zoom, shiftX: p.shiftX, shiftY: p.shiftY };
}

function applyPose(cam: T.OrthographicCamera, c: OrbitControls | null, p: CameraPose, width: number, height: number): void {
  cam.position.copy(p.pos);
  cam.up.set(0, 1, 0);
  cam.lookAt(p.target);
  cam.zoom = p.zoom;
  cam.setViewOffset(width, height, -p.shiftX, -p.shiftY, width, height);
  cam.updateProjectionMatrix();
  if (c) {
    c.target.copy(p.target);
    c.update();
  }
}

/**
 * Compute the camera pose that frames a ViewPreset tightly inside the free screen
 * rectangle. Uses setViewOffset so orbiting still turns around the view centre.
 */
function computeViewPose(cam: T.OrthographicCamera, viewId: ViewId, width: number, height: number, free: Rect, portraitOpening = false): CameraPose {
  const preset = VIEWS[viewId];
  const target = new T.Vector3((preset.minX + preset.maxX) / 2, -0.4, (preset.minZ + preset.maxZ) / 2);
  const dir = new T.Vector3(preset.dir[0], preset.dir[1], preset.dir[2]).normalize();
  const pos = target.clone().addScaledVector(dir, 60);

  const probe = cam.clone();
  probe.position.copy(pos);
  probe.up.set(0, 1, 0);
  probe.lookAt(target);
  probe.zoom = 1;
  probe.clearViewOffset();
  probe.updateProjectionMatrix();
  probe.updateMatrixWorld();

  let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
  const v = new T.Vector3();
  for (const x of [preset.minX, preset.maxX]) {
    for (const y of [-0.6, 1.4]) {
      for (const z of [preset.minZ, preset.maxZ]) {
        v.set(x, y, z).project(probe);
        const px = ((v.x + 1) / 2) * width;
        const py = ((1 - v.y) / 2) * height;
        minX = Math.min(minX, px); maxX = Math.max(maxX, px);
        minY = Math.min(minY, py); maxY = Math.max(maxY, py);
      }
    }
  }
  const freeW = Math.max(100, free.right - free.left);
  const freeH = Math.max(100, free.bottom - free.top);
  const fitWidth = freeW / Math.max(1, maxX - minX);
  const fitHeight = freeH / Math.max(1, maxY - minY);
  const overview = Math.min(fitWidth, fitHeight) * preset.fill;
  // The wooden frame extends beyond the Map. Fit the frame vertically on tall phones.
  const zoom = portraitOpening ? Math.max(overview * 1.7, fitHeight * 0.96) : overview;
  const cx = width / 2 + ((minX + maxX) / 2 - width / 2) * zoom;
  const cy = height / 2 + ((minY + maxY) / 2 - height / 2) * zoom;
  const shiftX = (free.left + free.right) / 2 - cx;
  const shiftY = (free.top + free.bottom) / 2 - cy;
  return { pos, target, zoom, shiftX, shiftY };
}
