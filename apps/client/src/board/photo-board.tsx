// The Photo board: the Board for a computer without a graphics card. A Photo of
// the lit 3D scene lies still, and trains, light and smoke are drawn on it in
// Canvas 2D. It moves and zooms but does not turn, and it draws nothing when
// nothing changes. Same props and same feel as the 3D board (Board.tsx).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RouteId } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import { sound } from '../sound.js';
import type { BoardProps } from './Board.js';
import type { Rect } from './camera.js';
import { LAND_TOP, RAIL_TOP, seatClay, SLOT_TOP } from './content.js';
import { journeyPoints } from './journey.js';
import { placeLabels, type LabelBox } from './labels.js';
import { layOut } from './layout.js';
import { fromPhoto, onPhoto, PHOTO } from './photo-camera.js';
import { canvasOf, files, haveSmallPhoto, loadFiles } from './photo-files.js';
import { around, chimneyOf, Drift, drawPath, drawWaiting, Falling, Puffs, Trip, type Moment } from './photo-life.js';
import { PhotoPainter, type Box, type PhotoState } from './photo-paint.js';
import { drift, fitView, keepOnMap, mixViews, sameView, zoomAt, type PhotoView } from './photo-view.js';
import type { StageProps } from './Stage.js';
import { slotAt } from './tracks.js';
import type { ViewId } from './views.js';

/** How long the picture takes from one view to another, in milliseconds. */
const GLIDE_MS = 620;
/** How soon the picture catches up with a wheel or a push, in milliseconds. */
const SOFT_MS = 75;
/** Boats, smoke and the slow look over the front page move this often, a light along a Ticket path and a waiting train this often. */
const AMBIENT_FPS = 12;
const LIGHT_FPS = 20;
const NUDGE_MS = 380;
/** More pixels than this cost more than they show. */
const MOST_PIXELS = 3_200_000;
const FILL = { position: 'absolute', inset: 0, overflow: 'hidden', background: '#3a2418' } as const;

const lessMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const calm = () => lessMotion.matches;

/** The view a table opens with. On a tall phone the whole Map would be tiny: open closer, and let the Player move it. */
function openingView(props: { attract?: boolean; viewId: ViewId; resetKey: number; freeRect: () => Rect }, width: number, height: number): PhotoView {
  const free = props.freeRect();
  if (props.attract) return drift(calm() ? 0 : performance.now() / 1000, free);
  const fit = fitView(props.viewId, width, height, free);
  if (props.resetKey > 0 || props.viewId !== 'full' || free.right - free.left >= free.bottom - free.top) return fit;
  return zoomAt(fit, (free.left + free.right) / 2, (free.top + free.bottom) / 2, 1.95, fit);
}

/** The small Photo, while the 3D board is on its way. */
export function SmallPhoto(props: StageProps) {
  const [view, setView] = useState<PhotoView | null>(null);
  useLayoutEffect(() => setView(openingView(props, window.innerWidth, window.innerHeight)), []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!view) return null;
  const { width, height, table, centre } = PHOTO;
  const at = (l: number, t: number, w: number, h: number) => ({ position: 'absolute', left: view.x + l * view.scale, top: view.y + t * view.scale, width: w * view.scale, height: h * view.scale, maxWidth: 'none' }) as const;
  const wide = [table.width * table.scale, table.height * table.scale] as const;
  return (
    <div style={FILL}>
      <img alt="" src="/board/table.webp" style={at(centre.x - wide[0] / 2, centre.y - wide[1] / 2, ...wide)} />
      <img alt="" src="/board/photo-small.webp" onLoad={(e) => haveSmallPhoto(e.currentTarget)} style={at(0, 0, width, height)} />
    </div>
  );
}

export function PhotoBoard(props: StageProps) {
  const root = useRef<HTMLDivElement | null>(null);
  const table = useRef<PhotoTable | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [broken, setBroken] = useState<unknown>(null);
  // The page around this decides what to say (safety.tsx).
  if (broken) throw broken;

  useLayoutEffect(() => {
    const t = new PhotoTable(root.current!, latest.current, setBroken);
    table.current = t;
    return () => { t.stop(); table.current = null; };
  }, []);
  useEffect(() => table.current!.update(props));
  // The window or a City label has a new size. Through React, so the panels have moved before the Map looks for its place between them.
  const [sizes, setSizes] = useState(0);
  useEffect(() => {
    // It can still answer once after the Board is gone.
    const watch = new ResizeObserver(() => { if (table.current?.resized()) setSizes((n) => n + 1); });
    for (const el of [root.current!, ...latest.current.labels.current?.values() ?? []]) watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useEffect(() => table.current!.look(), [props.viewId, props.resetKey, props.layoutKey, sizes]);

  return <div ref={root} className="photo-board" data-board-kind="photo" style={{ ...FILL, touchAction: 'none', cursor: props.attract ? undefined : 'grab' }} />;
}

/** Everything behind the component: the layers, the view, the pointer and the clock. */
class PhotoTable {
  private readonly layout = layOut(US_MAP);
  private readonly painter = new PhotoPainter(this.layout);
  private readonly puffs = new Puffs();
  private readonly falling = new Falling(this.painter, this.puffs, (route) => this.whole(route));
  private readonly trip = new Trip(this.painter, this.puffs);
  /** Holds the layers, so the whole Table can shake. */
  private readonly inner = document.createElement('div');
  private readonly still = canvasOf(1, 1);
  private readonly live = canvasOf(1, 1);
  private readonly drifters: Drift;
  private readonly undo: (() => void)[] = [];

  private width = 1;
  private height = 1;
  private dpr = 1;
  private view: PhotoView = { x: 0, y: 0, scale: 0.5 };
  /** Where the view is going, softly. */
  private goal: PhotoView = this.view;
  private glide: { from: PhotoView; to: PhotoView; started: number } | null = null;
  private wholeView: PhotoView = this.view;
  private free: Rect = { left: 0, top: 0, right: 1, bottom: 1 };
  private hover: RouteId | null = null;
  /** The hand has moved the Map since the last frame. */
  private carried = false;
  private fingers = new Map<number, { x: number; y: number }>();

  private dirty = true;
  /** What the still layer shows. */
  private state!: PhotoState;
  /** False when the still layer was painted for a moving Map. */
  private sharp = false;
  private frame = 0;
  private timer = 0;
  private before = 0;
  /** The next frame must come as soon as it can. */
  private busy = false;
  private nudgedAt = -Infinity;
  private smokedAt = 0;
  private driftedAt = 0;
  private liveBox: Box | null = null;
  private liveAt = 0;
  private placedAt = -Infinity;
  /** The labels must find new places. */
  private crowded = true;
  private readonly places = new Map<string, { dx: number; dy: number; hidden: boolean }>();
  private drawn = 0;
  private readonly pace = { slow: 0, fast: 0, count: 0, last: 0 };
  /** False on a computer that is too slow for decoration. */
  private lively = true;
  private gone = false;

  constructor(private readonly root: HTMLElement, private props: StageProps, onBroken: (error: unknown) => void) {
    this.inner.style.cssText = 'position:absolute;inset:0';
    this.still.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
    this.live.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;display:none';
    root.append(this.inner);
    this.inner.append(this.still);
    this.drifters = new Drift(this.inner);
    this.inner.append(this.live);

    this.falling.claim(props.claims, performance.now(), true);
    this.measure();
    this.view = this.goal = openingView(props, this.width, this.height);

    const loading = loadFiles(() => this.change());
    this.undo.push(loading.stop);
    loading.done.then(() => { if (!this.gone) document.body.dataset.board = 'ready'; }, onBroken);

    const ambient = setInterval(() => { if (!document.hidden && !calm() && this.lively) this.wake(); }, 1000 / AMBIENT_FPS);
    this.undo.push(() => clearInterval(ambient));
    if (!props.attract) this.listen();
    this.frame = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
    for (const f of this.undo) f();
    this.inner.remove();
  }

  /** New props: a new state of the Game, or a Route to light. */
  update(props: StageProps): void {
    if (props === this.props) return;
    const old = this.props;
    this.props = props;
    if (props.claims !== old.claims) this.falling.claim(props.claims, performance.now(), props.attract || calm());
    const keys = ['claims', 'colors', 'lit', 'selected', 'externalHover', 'path', 'focusCities', 'lastClaim', 'marks', 'myColor'] as const;
    if (keys.some((key) => props[key] !== old[key])) this.change();
    if (props.journey?.id !== old.journey?.id) this.travel();
  }

  /** Paint everything again. */
  private change(): void {
    this.dirty = true;
    this.crowded = true;
    this.wake();
  }

  /** A Journey begins. */
  private travel(): void {
    const run = this.props.journey;
    if (!run || calm()) return;
    this.trip.start(journeyPoints(run.routes, this.layout.tracks, this.layout.stations), seatClay(run.color), performance.now());
    if (!this.props.attract) sound.play('whistle');
    this.wake();
  }

  /** The labels look for new places. True if the board itself has a new size. */
  resized(): boolean {
    this.crowded = true;
    this.wake();
    return this.root.clientWidth !== this.width || this.root.clientHeight !== this.height;
  }

  /** Goes to the chosen view: at once on load and in a new window, in a glide when the Player asks for another one. */
  look(): void {
    const resized = this.resized();
    if (resized) this.measure();
    else if (this.props.attract) return;
    this.free = this.props.freeRect();
    this.wholeView = fitView('full', this.width, this.height, this.free);
    const to = openingView(this.props, this.width, this.height);
    if (resized || this.before === 0 || calm()) this.jump(to);
    else this.glide = { from: this.view, to, started: performance.now() };
    this.wake();
  }

  private jump(to: PhotoView): void {
    this.glide = null;
    this.view = this.goal = to;
    this.change();
  }

  private measure(): void {
    this.width = Math.max(1, this.root.clientWidth);
    this.height = Math.max(1, this.root.clientHeight);
    const sharp = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MOST_PIXELS / (this.width * this.height)));
    this.dpr = this.lively ? Math.max(1, sharp) : 1;
  }

  private skip(): void {
    this.falling.skip();
    if (this.glide) this.jump(this.glide.to);
    this.change();
  }

  /** A whole train is down: a whistle, steam, and the Table shakes a little. */
  private whole(route: RouteId): void {
    sound.play('whistle');
    const loco = chimneyOf(this.painter, route);
    if (loco) this.puffs.steam(loco.x + Math.cos(loco.heading) * 0.3, loco.z + Math.sin(loco.heading) * 0.3);
    this.nudgedAt = performance.now();
  }

  // ---- The clock ------------------------------------------------------------

  private wake(): void {
    if (this.frame || this.gone) return;
    clearTimeout(this.timer);
    this.timer = 0;
    this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = (): void => {
    this.frame = 0;
    // Trains and symbols on nothing look broken. The first Photo wakes this again.
    if (files.photo.length === 0) return;
    const now = performance.now();
    const took = this.before ? now - this.before : 16;
    const wasBusy = this.busy;
    this.before = now;
    const moving = this.move(now, took);
    if (this.falling.step(now)) this.dirty = true;
    // One picture while the Map moves, and every line sharp when it has come to rest. The front page never rests.
    const drifting = Boolean(this.props.attract) && !calm() && this.lively;
    if (moving || this.dirty || !this.sharp && !drifting) this.paint(now, moving || drifting);

    const { selected, path, claims } = this.props;
    const waiting = selected !== null && !claims[selected];
    const light = !calm() && this.lively && (waiting || path.size > 0);
    const steam = this.steam(now);
    const fast = this.falling.routes.size > 0 || this.trip.running || this.puffs.some && !steam;
    if (fast || moving || now - this.liveAt >= 1000 / LIGHT_FPS - 4 || !light) this.paintLive(now, waiting);
    this.shake(now);
    if (this.crowded && (!moving || now - this.placedAt > 250)) this.placeLabels(now);

    // A Map that has just stopped still needs its sharp frame.
    this.busy = !this.sharp && !this.props.attract || fast || now - this.nudgedAt < NUDGE_MS + 50 || Boolean(this.props.alwaysDraw);
    if (this.props.alwaysDraw) this.dirty = true;
    this.keepPace(now, took, wasBusy && this.busy);
    if (this.busy) this.wake();
    else if (light && !this.timer) this.timer = window.setTimeout(() => { this.timer = 0; if (!document.hidden) this.wake(); }, 1000 / LIGHT_FPS);
  };

  /** Moves the view one step. True while it moves. */
  private move(now: number, took: number): boolean {
    if (this.props.attract) {
      if (calm() || !this.lively || now - this.driftedAt < 1000 / AMBIENT_FPS - 4) return false;
      this.driftedAt = now;
      this.view = drift(now / 1000, this.props.freeRect());
      return true;
    }
    if (this.glide) {
      const raw = Math.min(1, (now - this.glide.started) / GLIDE_MS);
      const t = raw < 0.5 ? 4 * raw ** 3 : 1 - (2 - 2 * raw) ** 3 / 2;
      this.view = this.goal = mixViews(this.glide.from, this.glide.to, t);
      if (raw >= 1) this.glide = null;
      this.crowded = true;
      return true;
    }
    if (this.view === this.goal) {
      const { carried } = this;
      this.carried = false;
      return carried;
    }
    const next = mixViews(this.view, this.goal, 1 - Math.exp(-Math.min(took, 100) / SOFT_MS));
    this.view = sameView(next, this.goal) ? this.goal : next;
    this.crowded = true;
    return true;
  }

  /** On a slow computer: fewer pixels first, then no decoration. Looks only at moments that want full speed. */
  private keepPace(now: number, took: number, busy: boolean): void {
    const p = this.pace;
    p.count++;
    if (now - p.last > 1000) {
      const el = this.props.stats.current;
      if (el) el.textContent = this.props.statsText(Math.round((p.count * 1000) / (now - p.last)), this.drawn);
      p.count = 0;
      p.last = now;
    }
    if (!busy || took > 2000 || !this.lively) return;
    if (took > 50) p.slow++; else p.fast++;
    if (p.slow + p.fast < 40) return;
    if (p.slow > p.fast) { this.lively = false; this.measure(); this.change(); }
    p.slow = p.fast = 0;
  }

  // ---- The layers -----------------------------------------------------------

  private paint(now: number, moving = false): void {
    if (this.dirty) {
      const p = this.props;
      this.state = { ...p, hovered: this.hover ?? p.externalHover, falling: this.falling.routes };
    }
    this.dirty = false;
    this.sharp = !moving;
    // A canvas with a new size is empty, so it gets its size only here, right before it is painted.
    setSize(this.still, this.width * this.dpr, this.height * this.dpr);
    const g = this.still.getContext('2d', { alpha: false })!;
    this.drawn = this.painter[moving ? 'moving' : 'still'](g, this.view, this.width, this.height, this.dpr, this.state);
    this.drifters.place(this.view, this.dpr, calm() ? 0 : now / 1000, !moving, this.width, this.height);
    if (!this.props.attract) this.followLabels();
  }

  /** The train that was claimed last still has steam up. True when that is the only smoke. */
  private steam(now: number): boolean {
    const { lastClaim, claims } = this.props;
    const loco = lastClaim && claims[lastClaim] ? chimneyOf(this.painter, lastClaim) : null;
    if (!loco || calm() || !this.lively || this.falling.routes.size > 0 || this.trip.running) return false;
    if (now - this.nudgedAt < 1600) return false;
    if (now - this.smokedAt > 480) {
      this.smokedAt = now;
      this.puffs.smoke(loco.x + Math.cos(loco.heading) * 0.3, RAIL_TOP + 1.15, loco.z + Math.sin(loco.heading) * 0.3, 0.17);
    }
    return true;
  }

  /** Draws what moves, on a canvas no bigger than it needs. */
  private paintLive(now: number, waiting: boolean): void {
    this.liveAt = now;
    const { path, selected, focusCities, marks, myColor } = this.props;
    const cities = [...focusCities].flatMap((city) => this.layout.stations.get(city) ?? []);
    const light = path.size > 0 || cities.length > 0;
    const boxes = [...this.falling.boxes(), ...this.trip.boxes(), ...this.puffs.boxes(now)];
    if (waiting) for (const b of this.painter.rails.get(selected!)?.berths ?? []) boxes.push(around(b, 1.2, 2.8));
    if (light && !calm()) {
      for (const route of path) boxes.push(this.painter.rails.get(route)!.box);
      for (const at of cities) boxes.push(around(at, 2.4, 2.4));
    }
    const box = this.onScreen(boxes);
    if (!box) {
      if (this.liveBox) { this.liveBox = null; this.live.style.display = 'none'; }
    } else {
      const { live, dpr } = this;
      setSize(live, (box.r - box.l) * dpr, (box.b - box.t) * dpr);
      const old = this.liveBox;
      if (!old || old.l !== box.l || old.t !== box.t || old.r !== box.r || old.b !== box.b) {
        live.style.cssText = `position:absolute;left:${box.l}px;top:${box.t}px;width:${box.r - box.l}px;height:${box.b - box.t}px;pointer-events:none`;
        this.liveBox = box;
      }
      const g = live.getContext('2d')!;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, live.width, live.height);
      const m: Moment = { g, view: { scale: this.view.scale, x: this.view.x - box.l, y: this.view.y - box.t }, dpr, now };
      const { state } = this;
      if (light && !calm()) drawPath(m, this.painter, state, cities);
      if (waiting) drawWaiting(m, this.painter, selected!, seatClay(myColor ?? marks[0]?.color ?? '#ffd23c'));
      this.falling.draw(m, state);
      this.trip.draw(m);
      this.puffs.draw(m);
    }
    if (this.sharp && !calm() && this.lively && now - this.driftedAt >= 1000 / AMBIENT_FPS - 4) {
      this.driftedAt = now;
      this.drifters.place(this.view, this.dpr, now / 1000, true, this.width, this.height);
    }
  }

  /** All boxes as one, in CSS pixels, in steps of 32 so its size does not change every frame. Null when nothing is on screen. */
  private onScreen(boxes: Box[]): Box | null {
    const { scale, x, y } = this.view;
    let all: Box | null = null;
    for (const b of boxes) {
      const l = Math.max(0, Math.floor((b.l * scale + x) / 32) * 32);
      const t = Math.max(0, Math.floor((b.t * scale + y) / 32) * 32);
      const r = Math.min(this.width, Math.ceil((b.r * scale + x) / 32) * 32);
      const d = Math.min(this.height, Math.ceil((b.b * scale + y) / 32) * 32);
      if (r <= l || d <= t) continue;
      all = all ? { l: Math.min(all.l, l), t: Math.min(all.t, t), r: Math.max(all.r, r), b: Math.max(all.b, d) } : { l, t, r, b: d };
    }
    return all;
  }

  /** The last Wagon of a train shakes the Table a little. */
  private shake(now: number): void {
    const since = now - this.nudgedAt;
    if (since > NUDGE_MS + 100) return;
    const push = since < NUDGE_MS ? 5 * Math.sin(since / 26) * (1 - since / NUDGE_MS) ** 2 : 0;
    this.inner.style.transform = push ? `translateY(${push.toFixed(1)}px)` : '';
  }

  // ---- The City labels ------------------------------------------------------

  /** Finds the best place for every label. */
  private placeLabels(now: number): void {
    const p = this.props;
    const nodes = p.labels.current;
    if (p.attract || !nodes) return;
    this.placedAt = now;
    this.crowded = this.view !== this.goal || this.glide !== null;
    const { scale, x: vx, y: vy } = this.view;
    const boxes: LabelBox[] = [];
    let station = 7;
    for (const [city, at] of this.layout.stations) {
      const el = nodes.get(city);
      if (!el) continue;
      const s = onPhoto(at.x, LAND_TOP + 0.45, at.z);
      station = Math.max(7, 0.6 * s.scale * scale);
      // offsetWidth rounds; one pixel more keeps fractional widths from touching.
      boxes.push({ id: city, x: s.x * scale + vx, y: s.y * scale + vy, w: el.offsetWidth + 1, h: el.offsetHeight + 1, first: p.focusCities.has(city) || p.marks.some((m) => m.city === city), now: el.dataset.side, el });
    }
    const seen = boxes.filter((b) => b.x >= 0 && b.x <= this.width && b.y >= 0 && b.y <= this.height);
    const sights = this.layout.sights.map((s) => {
      const a = onPhoto(s.x - s.wide * 0.5, s.y + s.tall, s.z);
      const b = onPhoto(s.x + s.wide * 0.5, s.y, s.z);
      return { l: a.x * scale + vx, t: a.y * scale + vy, r: b.x * scale + vx, b: b.y * scale + vy };
    });
    for (const b of placeLabels(seen, this.width <= 900 ? p.freeRect() : undefined, station, sights)) {
      this.places.set(b.id, { dx: b.left - b.x, dy: b.top - b.y, hidden: b.hidden });
      b.el.dataset.side = b.side;
    }
    this.followLabels();
  }

  /** Keeps every label at its Station while the Map moves. */
  private followLabels(): void {
    const { scale, x, y } = this.view;
    for (const [city, at] of this.layout.stations) {
      const el = this.props.labels.current?.get(city);
      const place = this.places.get(city);
      if (!el) continue;
      const s = onPhoto(at.x, LAND_TOP + 0.45, at.z);
      const [sx, sy] = [s.x * scale + x, s.y * scale + y];
      const show = place && !place.hidden && sx >= 0 && sx <= this.width && sy >= 0 && sy <= this.height;
      el.style.visibility = show ? '' : 'hidden';
      if (show) el.style.transform = `translate(${Math.round(sx + place.dx)}px, ${Math.round(sy + place.dy)}px)`;
    }
  }

  // ---- The pointer ----------------------------------------------------------

  /** The Route under a point of the screen. */
  private hit(x: number, y: number, touch: boolean): RouteId | null {
    const r = this.root.getBoundingClientRect();
    const { scale, x: vx, y: vy } = this.view;
    const on = fromPhoto((x - r.left - vx) / scale, (y - r.top - vy) / scale, SLOT_TOP);
    // A finger is about 14 pixels wide on each side.
    const pixel = PHOTO.distance / PHOTO.focal / scale;
    return slotAt(this.layout.tracks, on.x, on.z, touch ? Math.min(1, Math.max(0.2, 14 * pixel - 0.36)) : 0);
  }

  /** The hand or the wheel moves the Map. Under a hand it follows at once. */
  private push(next: PhotoView, atOnce = false): void {
    this.glide = null;
    this.goal = keepOnMap(next, this.wholeView, this.free);
    if (atOnce) { this.view = this.goal; this.carried = this.crowded = true; }
    this.wake();
  }

  private listen(): void {
    const { root } = this;
    const on = <K extends keyof HTMLElementEventMap>(name: K, run: (e: HTMLElementEventMap[K]) => void, options?: AddEventListenerOptions) => {
      root.addEventListener(name, run, options);
      this.undo.push(() => root.removeEventListener(name, run, options));
    };
    const point = (route: RouteId | null) => {
      if (route === this.hover) return;
      this.hover = route;
      this.dirty = true;
      this.wake();
    };
    let down = { x: 0, y: 0 };
    let dragged = false;
    /** The way of the hand over the last moments, in pixels per millisecond: the Map runs on a little when it lets go. */
    let speed = { x: 0, y: 0, at: 0 };

    on('pointerdown', (e) => {
      // The Player's hand always wins over a glide.
      this.glide = null;
      this.goal = this.view;
      if (this.fingers.size === 0) { down = { x: e.clientX, y: e.clientY }; dragged = false; }
      else dragged = true;
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      speed = { x: 0, y: 0, at: e.timeStamp };
      root.setPointerCapture(e.pointerId);
    });
    on('pointermove', (e) => {
      const finger = this.fingers.get(e.pointerId);
      const touch = e.pointerType === 'touch';
      if (!finger) {
        if (touch) return;
        const route = this.hit(e.clientX, e.clientY, false);
        root.style.cursor = route ? 'pointer' : 'grab';
        point(route);
        this.props.onHover(route, e.clientX, e.clientY);
        return;
      }
      const [dx, dy] = [e.clientX - finger.x, e.clientY - finger.y];
      if (!dragged && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= (touch ? 14 : 6)) return;
      if (!dragged) { root.style.cursor = 'grabbing'; point(null); this.props.onHover(null, 0, 0); }
      dragged = true;
      const other = [...this.fingers].find(([id]) => id !== e.pointerId)?.[1];
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const { goal } = this;
      if (other) {
        // Two fingers: the Map stays under both.
        const wide = Math.hypot(e.clientX - other.x, e.clientY - other.y) / Math.max(1, Math.hypot(finger.x - other.x, finger.y - other.y));
        const r = root.getBoundingClientRect();
        this.push(zoomAt({ ...goal, x: goal.x + dx / 2, y: goal.y + dy / 2 }, (e.clientX + other.x) / 2 - r.left, (e.clientY + other.y) / 2 - r.top, wide, this.wholeView), true);
        return;
      }
      const ms = Math.max(1, e.timeStamp - speed.at);
      const keep = Math.exp(-ms / 40);
      speed = { x: speed.x * keep + (dx / ms) * (1 - keep), y: speed.y * keep + (dy / ms) * (1 - keep), at: e.timeStamp };
      this.push({ ...goal, x: goal.x + dx, y: goal.y + dy }, true);
    });
    const up = (e: PointerEvent) => {
      if (!this.fingers.delete(e.pointerId)) return;
      if (dragged) {
        root.style.cursor = 'grab';
        const rest = Math.exp(-(e.timeStamp - speed.at) / 40);
        if (this.fingers.size === 0 && !calm() && rest > 0.1) this.push({ ...this.goal, x: this.goal.x + speed.x * 130 * rest, y: this.goal.y + speed.y * 130 * rest });
        return;
      }
      if (e.type !== 'pointerup' || e.button !== 0) return;
      const route = this.hit(e.clientX, e.clientY, e.pointerType === 'touch');
      this.skip();
      if (route) this.props.onRoute(route);
    };
    on('pointerup', up);
    on('pointercancel', up);
    // The right button moves the Map too, as it turns the 3D board. A menu would swallow the moment it is let go.
    on('contextmenu', (e) => e.preventDefault());
    on('pointerleave', () => { point(null); this.props.onHover(null, 0, 0); });
    on('wheel', (e) => {
      e.preventDefault();
      const r = root.getBoundingClientRect();
      const pixels = e.deltaY * (e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? 400 : 1);
      // A pinch on a trackpad comes as a small wheel with Ctrl.
      const factor = Math.exp(-Math.max(-240, Math.min(240, pixels)) * (e.ctrlKey ? 0.01 : 0.0016));
      this.push(zoomAt(this.goal, e.clientX - r.left, e.clientY - r.top, factor, this.wholeView));
    }, { passive: false });

    const key = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if ((e.key === 'Escape' || e.key === ' ') && tag !== 'INPUT' && tag !== 'TEXTAREA') this.skip();
    };
    window.addEventListener('keydown', key);
    this.undo.push(() => window.removeEventListener('keydown', key));

    // Read-only handles for tools and tests, the same as those of the 3D board.
    const handles = window.__board = {
      kind: 'photo' as const,
      where: (route: RouteId) => {
        const slots = this.layout.tracks.get(route)?.slots;
        const mid = slots?.[Math.floor(slots.length / 2)];
        if (!mid) return null;
        const s = onPhoto(mid.x, SLOT_TOP, mid.z);
        const r = root.getBoundingClientRect();
        return { x: r.left + s.x * this.view.scale + this.view.x, y: r.top + s.y * this.view.scale + this.view.y };
      },
      animating: () => this.falling.routes.size,
      lit: () => [...this.props.lit],
      claimed: () => Object.keys(this.props.claims),
      skip: () => this.skip(),
      calls: () => this.drawn,
      triangles: () => 0,
    };
    this.undo.push(() => { if (window.__board === handles) delete window.__board; });
  }
}

/** A new size empties a canvas, so only when it is new. */
function setSize(canvas: HTMLCanvasElement, width: number, height: number): void {
  const [w, h] = [Math.round(width), Math.round(height)];
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
}
