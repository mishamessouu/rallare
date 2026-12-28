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
import { PhotoTiles } from './photo-tiles.js';
import { drift, fitView, keepOnMap, mixViews, sameView, viewOf, zoomAt, type PhotoView } from './photo-view.js';
import type { StageProps } from './Stage.js';
import { slotAt } from './tracks.js';
import type { ViewId } from './views.js';

/** How long the picture takes from one view to another, in milliseconds. */
const GLIDE_MS = 620;
/** How soon the picture catches up with a wheel or a push, in milliseconds. */
const SOFT_MS = 75;
/** Boats and smoke move this often, a light along a Ticket path and a waiting train this often. */
const AMBIENT_FPS = 12;
const LIGHT_FPS = 20;
/** The front page moves this often while a train runs there, and half as often at other times. */
const LOOK_FPS = 30;
const NUDGE_MS = 380;
/** How long the Map takes to appear, in milliseconds. */
const APPEAR_MS = 500;
const FILL = { position: 'absolute', inset: 0, overflow: 'hidden' } as const;

const lessMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const calm = () => lessMotion.matches;

/** The view a table opens with. On a tall phone the whole Map would be tiny: open closer, and let the Player move it. */
function openingView(props: { attract?: boolean; viewId: ViewId; resetKey: number; freeRect: () => Rect; place?: BoardProps['place'] }, width: number, height: number): PhotoView {
  if (props.place?.current) return viewOf(props.place.current);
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

/** What Stage.tsx says when this board takes over from the 3D board. */
interface TakeOver {
  /** Where the Player had moved the Map, or null. */
  place?: BoardProps['place'];
  /** Everything on screen is painted. */
  onStanding?: () => void;
}

export function PhotoBoard(props: StageProps & TakeOver) {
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
    const watch = new ResizeObserver((changes) => { if (table.current?.resized(changes)) setSizes((n) => n + 1); });
    for (const el of [root.current!, ...latest.current.labels.current?.values() ?? []]) watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useEffect(() => table.current!.look(), [props.viewId, props.resetKey, props.layoutKey, sizes]);

  return <div ref={root} className="photo-board" data-board-kind="photo" style={{ ...FILL, touchAction: 'none', cursor: props.attract ? undefined : 'grab' }} />;
}

/** Everything behind the component: the world, the view, the pointer and the clock. */
class PhotoTable {
  private readonly layout = layOut(US_MAP);
  private readonly painter = new PhotoPainter(this.layout);
  private readonly puffs = new Puffs();
  private readonly falling = new Falling(this.painter, this.puffs, (route) => this.whole(route));
  private readonly trip = new Trip(this.painter, this.puffs);
  /** Holds everything that lies on the Map. A drag or a zoom changes its transform and nothing else. */
  private readonly world = document.createElement('div');
  private readonly tiles: PhotoTiles;
  private readonly drifters: Drift;
  private readonly live = canvasOf(1, 1);
  private readonly undo: (() => void)[] = [];

  /** The place of the board in the window, and its size. */
  private left = 0;
  private top = 0;
  private width = 1;
  private height = 1;
  private view: PhotoView = { x: 0, y: 0, scale: 0.5 };
  /** Where the view is going, softly. */
  private goal: PhotoView = this.view;
  private glide: { from: PhotoView; to: PhotoView; started: number } | null = null;
  private wholeView: PhotoView = this.view;
  private free: Rect = { left: 0, top: 0, right: 1, bottom: 1 };
  /** Where the corner of the Photo is on screen, in whole pixels of the screen. */
  private corner = { x: 0, y: 0 };
  private hover: RouteId | null = null;
  private fingers = new Map<number, { x: number; y: number }>();

  private dirty = true;
  /** What the tiles show. */
  private state!: PhotoState;
  private frame = 0;
  private timer = 0;
  private before = 0;
  private nudgedAt = -Infinity;
  private smokedAt = 0;
  private driftedAt = 0;
  private liveBox: Box | null = null;
  private liveAt = 0;
  /** The labels must find new places. */
  private crowded = true;
  private readonly labelSizes = new Map<Element, { w: number; h: number }>();
  private readonly places = new Map<string, { dx: number; dy: number; hidden: boolean; at: string }>();
  /** Labels of Cities outside the screen. They show only while the Map moves, when their City may come in. */
  private outside: HTMLElement[] = [];
  /** The view and the corner when every label was put at its Station. */
  private labelled = { scale: 0, x: 0, y: 0 };
  private readonly count = { frames: 0, since: 0 };
  private standing = false;
  /** The page shows before the Photo has arrived. */
  private readonly late = files.photo.length === 0;
  private gone = false;

  constructor(private readonly root: HTMLElement, private props: StageProps & TakeOver, onBroken: (error: unknown) => void) {
    this.world.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform';
    this.live.style.cssText = 'position:absolute;pointer-events:none;display:none';
    root.append(this.world);
    this.tiles = new PhotoTiles(this.world, this.painter);
    this.drifters = new Drift(this.world);
    this.world.append(this.live);

    this.falling.claim(props.claims, performance.now(), true);
    this.measure();
    this.view = this.goal = openingView(props, this.width, this.height);

    const loading = loadFiles(() => { this.tiles.spoil(); this.change(); });
    this.undo.push(loading.stop);
    loading.done.catch(onBroken);

    let beat = 0;
    const ambient = setInterval(() => {
      if (!document.hidden && !calm() && (!props.attract || beat++ % 2 === 0 || this.trip.running)) this.wake();
    }, 1000 / (props.attract ? LOOK_FPS : AMBIENT_FPS));
    this.undo.push(() => clearInterval(ambient));
    if (!props.attract) this.listen();
    this.frame = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
    for (const f of this.undo) f();
    this.world.remove();
    // The 3D board puts the labels on screen itself.
    const sheet = this.sheet();
    if (sheet) { setTransform(sheet, ''); sheet.style.overflow = ''; }
  }

  /** New props: a new state of the Game, or a Route to light. */
  update(props: StageProps & TakeOver): void {
    if (props === this.props) return;
    const old = this.props;
    this.props = props;
    if (props.claims !== old.claims) this.falling.claim(props.claims, performance.now(), props.attract || calm());
    const keys = ['claims', 'colors', 'lit', 'selected', 'externalHover', 'path', 'focusCities', 'lastClaim', 'marks', 'myColor'] as const;
    if (keys.some((key) => props[key] !== old[key])) this.change();
    if (props.focusCities !== old.focusCities || props.marks !== old.marks) this.crowded = true;
    if (props.journey?.id !== old.journey?.id) this.travel();
  }

  /** Something on the Board looks different now. */
  private change(): void {
    this.dirty = true;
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

  /** The browser tells the size of each label when it changes, so nothing here asks for the layout. True if the board itself has a new size. */
  resized(changes: ResizeObserverEntry[] = []): boolean {
    for (const { target, borderBoxSize: [box] } of changes) {
      // The size is rounded; one pixel more keeps fractional widths from touching.
      if (target !== this.root) this.labelSizes.set(target, { w: Math.round(box!.inlineSize) + 1, h: Math.round(box!.blockSize) + 1 });
    }
    this.crowded = true;
    this.wake();
    return this.root.clientWidth !== this.width || this.root.clientHeight !== this.height;
  }

  /** Goes to the chosen view: at once on load and in a new window, in a glide when the Player asks for another one. */
  look(): void {
    const resized = this.resized();
    if (resized) this.measure();
    else if (this.props.attract && this.before > 0) return;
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
    this.crowded = true;
    this.wake();
  }

  private measure(): void {
    const r = this.root.getBoundingClientRect();
    [this.left, this.top] = [r.left, r.top];
    this.width = Math.max(1, this.root.clientWidth);
    this.height = Math.max(1, this.root.clientHeight);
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
    const first = this.before === 0;
    const took = first ? 16 : now - this.before;
    this.before = now;
    const moving = this.move(now, took);
    if (this.falling.step(now)) this.dirty = true;
    const changed = this.dirty;
    if (changed) {
      this.dirty = false;
      this.state = { ...this.props, hovered: this.hover ?? this.props.externalHover, falling: this.falling.routes };
      this.tiles.show(this.state);
    }
    const { left, fresh, shown } = this.tiles.step({
      view: this.view, goal: this.glide?.to ?? this.goal, width: this.width, height: this.height,
      // More than two pixels for each pixel of the page show nothing more.
      dpr: Math.min(window.devicePixelRatio || 1, 2), moving, busy: this.falling.routes.size > 0 || this.trip.running, sure: this.glide !== null, now,
    });
    this.place(now);
    const landed = shown && this.falling.handOver();
    // On a computer that needs more than a frame for the first picture, a fade would take the time that the Board needs to open.
    if (first && this.late && !calm() && performance.now() - now < 20) this.world.animate({ opacity: [0, 1] }, APPEAR_MS);

    const { selected, path, claims } = this.props;
    const waiting = selected !== null && !claims[selected];
    const light = !calm() && (waiting || path.size > 0);
    const steam = this.steam(now);
    const fast = this.falling.routes.size > 0 || this.trip.running || this.puffs.some && !steam;
    // The front page moves by its timer. That is smooth enough for a train nobody waits for, and costs half.
    const full = fast && !this.props.attract;
    if (full || changed || fresh || landed || now - this.liveAt >= 1000 / (fast ? LOOK_FPS : LIGHT_FPS) - 4) this.paintLive(now, waiting);
    // With less motion a frame comes only when something has changed, and then more of them may be on screen.
    if (fresh || calm() || this.props.attract || now - this.driftedAt >= 1000 / AMBIENT_FPS - 4) {
      this.driftedAt = now;
      this.drifters.place(this.tiles.view, calm() ? 0 : now / 1000, this.sight());
    }
    // The names look for new places when the hand has let go, and after the answer to a click: they would cost that frame too much.
    if (this.crowded && !changed && !moving && this.fingers.size === 0) this.placeLabels();

    const busy = left || changed || moving || full || now - this.nudgedAt < NUDGE_MS + 50 || Boolean(this.props.alwaysDraw);
    if (shown && files.whole && !this.standing) {
      this.standing = true;
      document.body.dataset.board = 'ready';
      this.props.onStanding?.();
    }
    this.countFrames(now);
    if (busy) this.wake();
    else if (light && !this.timer) this.timer = window.setTimeout(() => { this.timer = 0; if (!document.hidden) this.wake(); }, 1000 / LIGHT_FPS);
  };

  /** Moves the view one step. True while it moves. */
  private move(now: number, took: number): boolean {
    if (this.props.attract) {
      // So slow that a timer is enough and a frame has time for painting.
      if (!calm()) this.view = this.goal = drift(now / 1000, this.free);
      return false;
    }
    const old = this.view;
    if (this.glide) {
      const raw = Math.min(1, (now - this.glide.started) / GLIDE_MS);
      const t = raw < 0.5 ? 4 * raw ** 3 : 1 - (2 - 2 * raw) ** 3 / 2;
      this.view = this.goal = mixViews(this.glide.from, this.glide.to, t);
      if (raw >= 1) this.glide = null;
    } else if (this.view !== this.goal) {
      // A hand on the Map has already moved the goal: then the Map is there at once.
      const next = this.fingers.size > 0 ? this.goal : mixViews(this.view, this.goal, 1 - Math.exp(-Math.min(took, 100) / SOFT_MS));
      this.view = sameView(next, this.goal) ? this.goal : next;
    }
    if (this.view === old) return this.glide !== null;
    this.crowded = true;
    for (const el of this.outside) el.style.visibility = '';
    this.outside = [];
    return true;
  }

  private countFrames(now: number): void {
    const c = this.count;
    c.frames++;
    if (now - c.since < 1000) return;
    const el = this.props.stats.current;
    if (el) el.textContent = this.props.statsText(Math.round((c.frames * 1000) / (now - c.since)), this.tiles.painted);
    c.frames = 0;
    c.since = now;
  }

  // ---- The world ------------------------------------------------------------

  /** Puts the world where the view wants it. The last Wagon of a train shakes it a little. */
  private place(now: number): void {
    const { view } = this;
    const on = this.tiles.view;
    // On whole pixels of the screen, so a tile is copied and not mixed. A stretched one is mixed anyway.
    const pixels = window.devicePixelRatio || 1;
    const whole = (n: number) => Math.round(n * pixels) / pixels;
    const sharp = 1 / this.tiles.dpr;
    const still = Math.abs(view.scale / on.scale / sharp - 1) < 1e-6;
    const by = still ? sharp : view.scale / on.scale;
    let [x, y] = [view.x - on.x * by, view.y - on.y * by];
    if (still) [x, y] = [whole(x), whole(y)];
    this.corner = { x: x + on.x * by, y: y + on.y * by };
    const since = now - this.nudgedAt;
    const push = since < NUDGE_MS ? whole(5 * Math.sin(since / 26) * (1 - since / NUDGE_MS) ** 2) : 0;
    setTransform(this.world, `translate(${x}px,${y + push}px)${by === 1 ? '' : ` scale(${by})`}`);
    if (!this.props.attract) this.followLabels();
  }

  /** The part of the Photo on screen. */
  private sight(): Box {
    const { scale, x, y } = this.view;
    return { l: -x / scale, t: -y / scale, r: (this.width - x) / scale, b: (this.height - y) / scale };
  }

  /** The train that was claimed last still has steam up. True when that is the only smoke. */
  private steam(now: number): boolean {
    const { lastClaim, claims } = this.props;
    const loco = lastClaim && claims[lastClaim] ? chimneyOf(this.painter, lastClaim) : null;
    if (!loco || calm() || this.falling.routes.size > 0 || this.trip.running) return false;
    if (now - this.nudgedAt < 1600) return false;
    if (now - this.smokedAt > 480) {
      this.smokedAt = now;
      this.puffs.smoke(loco.x + Math.cos(loco.heading) * 0.3, RAIL_TOP + 1.15, loco.z + Math.sin(loco.heading) * 0.3, 0.17);
    }
    return true;
  }

  /** Draws what moves by itself, on a canvas no bigger than it needs. It lies in the world, so it follows the Map. */
  private paintLive(now: number, waiting: boolean): void {
    this.liveAt = now;
    const { path, selected, focusCities, marks, myColor } = this.props;
    const cities = [...focusCities].flatMap((city) => this.layout.stations.get(city) ?? []);
    const light = path.size > 0 || cities.length > 0;
    const boxes = [...this.falling.boxes(), ...this.trip.boxes(now), ...this.puffs.boxes(now)];
    if (waiting) for (const b of this.painter.rails.get(selected!)?.berths ?? []) boxes.push(around(b, 1.2, 2.8));
    if (light && !calm()) {
      for (const route of path) boxes.push(this.painter.rails.get(route)!.box);
      for (const at of cities) boxes.push(around(at, 2.4, 2.4));
    }
    const { live } = this;
    const { view } = this.tiles;
    const box = this.onScreen(boxes);
    const old = this.liveBox;
    this.liveBox = box;
    if (!box) {
      if (old) live.style.display = 'none';
      return;
    }
    setSize(live, box.r - box.l, box.b - box.t);
    if (!old || old.l !== box.l || old.t !== box.t || old.r !== box.r || old.b !== box.b) {
      live.style.cssText = `position:absolute;left:${box.l}px;top:${box.t}px;pointer-events:none`;
    }
    const g = live.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, live.width, live.height);
    const m: Moment = { g, view: { ...view, x: view.x - box.l, y: view.y - box.t }, now };
    const { state } = this;
    if (light && !calm()) drawPath(m, this.painter, state, cities);
    if (waiting) drawWaiting(m, this.painter, selected!, seatClay(myColor ?? marks[0]?.color ?? '#ffd23c'));
    this.falling.draw(m, state);
    this.trip.draw(m);
    this.puffs.draw(m);
  }

  /** All boxes on screen as one, in pixels of the world, in steps of 32 so its size does not change every frame. Null when there is none. */
  private onScreen(boxes: Box[]): Box | null {
    const { scale, x, y } = this.tiles.view;
    const sight = this.sight();
    let all: Box | null = null;
    for (const b of boxes) {
      const l = Math.floor((Math.max(b.l, sight.l) * scale + x) / 32) * 32;
      const t = Math.floor((Math.max(b.t, sight.t) * scale + y) / 32) * 32;
      const r = Math.ceil((Math.min(b.r, sight.r) * scale + x) / 32) * 32;
      const d = Math.ceil((Math.min(b.b, sight.b) * scale + y) / 32) * 32;
      if (r <= l || d <= t) continue;
      all = all ? { l: Math.min(all.l, l), t: Math.min(all.t, t), r: Math.max(all.r, r), b: Math.max(all.b, d) } : { l, t, r, b: d };
    }
    return all;
  }

  // ---- The City labels ------------------------------------------------------

  /** The element that holds all labels. */
  private sheet(): HTMLElement | null { return this.props.labels.current?.values().next().value?.parentElement ?? null; }

  /** Finds the best place for every label. */
  private placeLabels(): void {
    const p = this.props;
    const nodes = p.labels.current;
    if (p.attract || !nodes) return;
    this.crowded = false;
    const { scale, x: vx, y: vy } = this.view;
    const boxes: LabelBox[] = [];
    let station = 7;
    for (const [city, at] of this.layout.stations) {
      const el = nodes.get(city);
      const size = el && this.labelSizes.get(el);
      if (!size) continue;
      const s = onPhoto(at.x, LAND_TOP + 0.45, at.z);
      station = Math.max(7, 0.6 * s.scale * scale);
      boxes.push({ id: city, x: s.x * scale + vx, y: s.y * scale + vy, ...size, first: p.focusCities.has(city) || p.marks.some((m) => m.city === city), now: el.dataset.side, el });
    }
    const seen = (b: LabelBox) => b.x >= 0 && b.x <= this.width && b.y >= 0 && b.y <= this.height;
    const sights = this.layout.sights.map((s) => {
      const a = onPhoto(s.x - s.wide * 0.5, s.y + s.tall, s.z);
      const b = onPhoto(s.x + s.wide * 0.5, s.y, s.z);
      return { l: a.x * scale + vx, t: a.y * scale + vy, r: b.x * scale + vx, b: b.y * scale + vy };
    });
    const inside = placeLabels(boxes.filter(seen), this.width <= 900 ? p.freeRect() : undefined, station, sights);
    const outside = placeLabels(boxes.filter((b) => !seen(b)), undefined, station);
    for (const b of [...inside, ...outside]) {
      this.places.set(b.id, { dx: b.left - b.x, dy: b.top - b.y, hidden: b.hidden, at: '' });
      if (b.el.dataset.side !== b.side) b.el.dataset.side = b.side;
      b.el.style.visibility = b.hidden || !seen(b) ? 'hidden' : '';
    }
    this.outside = outside.map((b) => this.props.labels.current!.get(b.id)!);
    this.setLabels();
  }

  /** Keeps every label at its Station while the Map moves. */
  private followLabels(): void {
    const sheet = this.sheet();
    if (!sheet) return;
    // A Map that only slides takes all labels with it in one go.
    if (this.view.scale !== this.labelled.scale) this.setLabels();
    else setTransform(sheet, `translate(${this.corner.x - this.labelled.x}px,${this.corner.y - this.labelled.y}px)`);
  }

  /** Puts each label at its Station. */
  private setLabels(): void {
    const { scale, x, y } = this.view;
    this.labelled = { scale, ...this.corner };
    const sheet = this.sheet();
    if (sheet) {
      // A label outside the screen may slide in.
      sheet.style.overflow = 'visible';
      setTransform(sheet, 'translate(0px,0px)');
    }
    for (const [city, place] of this.places) {
      const el = this.props.labels.current?.get(city);
      const at = this.layout.stations.get(city);
      if (!el || !at || place.hidden) continue;
      const s = onPhoto(at.x, LAND_TOP + 0.45, at.z);
      const to = `translate(${Math.round(s.x * scale + x + place.dx)}px, ${Math.round(s.y * scale + y + place.dy)}px)`;
      if (place.at !== to) el.style.transform = place.at = to;
    }
  }

  // ---- The pointer ----------------------------------------------------------

  /** The Route under a point of the screen. */
  private hit(x: number, y: number, touch: boolean): RouteId | null {
    const { scale, x: vx, y: vy } = this.view;
    const on = fromPhoto((x - this.left - vx) / scale, (y - this.top - vy) / scale, SLOT_TOP);
    // A finger is about 14 pixels wide on each side.
    const pixel = PHOTO.distance / PHOTO.focal / scale;
    return slotAt(this.layout.tracks, on.x, on.z, touch ? Math.min(1, Math.max(0.2, 14 * pixel - 0.36)) : 0);
  }

  /** The hand or the wheel moves the Map. Under a hand it follows at once. */
  private push(next: PhotoView): void {
    this.glide = null;
    this.goal = keepOnMap(next, this.wholeView, this.free);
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
      this.change();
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
        this.push(zoomAt({ ...goal, x: goal.x + dx / 2, y: goal.y + dy / 2 }, (e.clientX + other.x) / 2 - this.left, (e.clientY + other.y) / 2 - this.top, wide, this.wholeView));
        return;
      }
      const ms = Math.max(1, e.timeStamp - speed.at);
      const keep = Math.exp(-ms / 40);
      speed = { x: speed.x * keep + (dx / ms) * (1 - keep), y: speed.y * keep + (dy / ms) * (1 - keep), at: e.timeStamp };
      this.push({ ...goal, x: goal.x + dx, y: goal.y + dy });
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
      const pixels = e.deltaY * (e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? 400 : 1);
      // A pinch on a trackpad comes as a small wheel with Ctrl.
      const factor = Math.exp(-Math.max(-240, Math.min(240, pixels)) * (e.ctrlKey ? 0.01 : 0.0016));
      this.push(zoomAt(this.goal, e.clientX - this.left, e.clientY - this.top, factor, this.wholeView));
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
        return { x: this.left + s.x * this.view.scale + this.view.x, y: this.top + s.y * this.view.scale + this.view.y };
      },
      animating: () => this.falling.routes.size,
      lit: () => [...this.props.lit],
      claimed: () => Object.keys(this.props.claims),
      skip: () => this.skip(),
      calls: () => this.tiles.painted,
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

const transforms = new WeakMap<HTMLElement, string>();
/** Tells the browser only when it is new: the same words again would still cost it a look. */
function setTransform(el: HTMLElement, to: string): void {
  if (transforms.get(el) === to) return;
  transforms.set(el, to);
  el.style.transform = to;
}
