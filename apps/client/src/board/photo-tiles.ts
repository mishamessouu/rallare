// The still picture of the Map as small canvases, the way online maps do it: a
// drag or a zoom moves finished tiles, and only what is new or has changed is
// painted. This file decides which tiles, in which order, and how many a frame.
import { canvasOf, files } from './photo-files.js';
import type { Box, PhotoPainter, PhotoState } from './photo-paint.js';
import type { PhotoView } from './photo-view.js';

/** The side of a tile, in its own pixels. */
export const TILE = 512;
/** From one tile to the next. They lie a little over each other, so no line shows between them while they are stretched. */
export const STEP = TILE - 2;
/** Tiles this far outside the screen are painted before anybody sees them. */
const RING = 256;
/** So long may the tiles of one frame take, in milliseconds: while something moves, and at rest. */
const MOVING_MS = 4;
const RESTING_MS = 9;
/** The same at rest on a slow computer for a change, which shows only when all its tiles are ready. */
const CHANGE_MS = 30;
/** A wheel that has been quiet this long has found its zoom, in milliseconds. */
const QUIET_MS = 100;
/** So many canvases wait for new tiles: what a zoom needs. */
const SPARE = 24;

export interface Cell { col: number; row: number }
const WHOLE: Box = { l: 0, t: 0, r: TILE, b: TILE };

const grow = (b: Box, by: number): Box => ({ l: b.l - by, t: b.t - by, r: b.r + by, b: b.b + by });

/** The cells that a box of pixels touches, those nearest its middle first. */
export function cellsIn(box: Box): Cell[] {
  const cells: Cell[] = [];
  for (let row = Math.floor(box.t / STEP); row * STEP < box.b; row++) for (let col = Math.floor(box.l / STEP); col * STEP < box.r; col++) cells.push({ col, row });
  const far = (c: Cell) => Math.hypot((c.col + 0.5) * STEP - (box.l + box.r) / 2, (c.row + 0.5) * STEP - (box.t + box.b) / 2);
  return cells.sort((a, b) => far(a) - far(b));
}

/** The part of a cell that a box covers, in whole pixels of that cell. */
export function partOf({ col, row }: Cell, box: Box): Box | null {
  const [x, y] = [col * STEP, row * STEP];
  const part = { l: Math.max(0, Math.floor(box.l - x)), t: Math.max(0, Math.floor(box.t - y)), r: Math.min(TILE, Math.ceil(box.r - x)), b: Math.min(TILE, Math.ceil(box.b - y)) };
  return part.l < part.r && part.t < part.b ? part : null;
}

interface Tile extends Cell {
  /** Shows a finished picture. A canvas that can be drawn on is copied by the browser for every frame, even when nothing was drawn. */
  screen: ImageBitmapRenderingContext;
  /** What must be painted again. */
  stale: Box | null;
  /** Its new picture. It waits for those of the other tiles, so a change shows everywhere at once. */
  coming: ImageBitmap | null;
  /** It has something to show. */
  ready: boolean;
}

/** Canvases that nobody needs now. A new one costs a slow computer as much as a frame has. */
const spare: ImageBitmapRenderingContext[] = [];

/** Every tile is painted here first. */
let desk: OffscreenCanvasRenderingContext2D | null = null;
/** How long a whole tile takes on this computer, in milliseconds. It changes slowly, so that one hiccup does not make a quick computer look slow. */
let tileMs = 4;
const HICCUP_MS = 12;

/** All tiles for one zoom. Its CSS pixels are the real pixels of the screen: so a tile has a whole size at every sharpness, and no seam. */
class Grid {
  readonly node = document.createElement('div');
  private readonly tiles = new Map<string, Tile>();

  constructor(readonly view: PhotoView, readonly dpr: number, private readonly painter: PhotoPainter) {
    this.node.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0';
  }

  get empty(): boolean { return this.tiles.size === 0; }

  /** Photo box to grid pixels. */
  toGrid(b: Box): Box {
    const { scale, x, y } = this.view;
    return { l: b.l * scale + x, t: b.t * scale + y, r: b.r * scale + x, b: b.b * scale + y };
  }

  /** The pixels of this grid that are on screen. */
  sight(v: PhotoView, width: number, height: number): Box {
    return grow(this.toGrid({ l: -v.x / v.scale, t: -v.y / v.scale, r: (width - v.x) / v.scale, b: (height - v.y) / v.scale }), 1);
  }

  fits(scale: number, dpr: number): boolean { return this.dpr === dpr && Math.abs(this.view.scale / (scale * dpr) - 1) < 1e-6; }

  covers(sight: Box): boolean { return cellsIn(sight).every((c) => this.tiles.get(`${c.col},${c.row}`)?.ready); }

  /** These parts of the Photo look different now. Without boxes: everything. */
  spoil(boxes?: Box[]): void {
    const spots = boxes?.map((b) => this.toGrid(b)) ?? [{ l: -Infinity, t: -Infinity, r: Infinity, b: Infinity }];
    for (const tile of this.tiles.values()) for (const spot of spots) {
      const part = partOf(tile, spot);
      const old = tile.stale;
      if (part) tile.stale = old ? { l: Math.min(old.l, part.l), t: Math.min(old.t, part.t), r: Math.max(old.r, part.r), b: Math.max(old.b, part.b) } : part;
    }
  }

  /** Paints what `box` needs while there is time for it. With `old` only tiles that show something, but not the latest. True when there is more to do. */
  paint(box: Box, state: PhotoState, time: (tiles: number) => boolean, old = false): boolean {
    for (const cell of cellsIn(box)) {
      const tile = this.tiles.get(`${cell.col},${cell.row}`);
      if (old && !tile?.ready) continue;
      const part = tile ? tile.stale : WHOLE;
      if (!part) continue;
      if (!time(((part.r - part.l) * (part.b - part.t)) / TILE ** 2)) return true;
      this.fill(tile ?? this.lay(cell, box), part, state);
    }
    return false;
  }

  /** Shows every picture that waits. */
  show(): void {
    for (const tile of this.tiles.values()) if (tile.coming) { tile.screen.transferFromImageBitmap(tile.coming); tile.coming = null; }
  }

  private fill(tile: Tile, part: Box, state: PhotoState): void {
    const start = performance.now();
    const whole = part.r - part.l === TILE && part.b - part.t === TILE;
    desk ??= new OffscreenCanvas(TILE, TILE).getContext('2d', { alpha: false })!;
    if (!whole) desk.drawImage(tile.coming ?? tile.screen.canvas as HTMLCanvasElement, 0, 0);
    this.painter.still(desk, { ...this.view, x: this.view.x - tile.col * STEP, y: this.view.y - tile.row * STEP }, part, state);
    tile.stale = null;
    // This makes the browser do the painting now and not after the frame, so the clock is honest.
    const picture = desk.canvas.transferToImageBitmap();
    if (tile.ready) tile.coming = picture; else tile.screen.transferFromImageBitmap(picture);
    tile.ready = true;
    if (whole) tileMs += (Math.min(performance.now() - start, HICCUP_MS) - tileMs) * 0.05;
  }

  /** A new tile for this cell. Those that are far away go. */
  private lay({ col, row }: Cell, box: Box): Tile {
    const near = grow(box, TILE);
    for (const t of this.tiles.values()) if (!partOf(t, near)) this.drop(t);
    const screen = spare.pop() ?? canvasOf(TILE, TILE).getContext('bitmaprenderer', { alpha: false })!;
    const canvas = screen.canvas as HTMLCanvasElement;
    canvas.style.cssText = `position:absolute;left:${col * STEP}px;top:${row * STEP}px`;
    const tile = { col, row, screen, stale: WHOLE, coming: null, ready: false };
    this.node.append(canvas);
    this.tiles.set(`${col},${row}`, tile);
    return tile;
  }

  private drop(tile: Tile): void {
    (tile.screen.canvas as HTMLCanvasElement).remove();
    this.tiles.delete(`${tile.col},${tile.row}`);
    if (spare.length < SPARE) spare.push(tile.screen);
  }

  remove(): void {
    this.node.remove();
    for (const tile of this.tiles.values()) this.drop(tile);
  }
}

/** One moment of the screen. */
export interface Glance {
  view: PhotoView;
  /** Where the view is going. */
  goal: PhotoView;
  width: number;
  height: number;
  dpr: number;
  /** The Map moves now, so a frame has little time for painting. */
  moving: boolean;
  /** A train falls or runs: the same. */
  busy: boolean;
  /** The goal will not change by itself. */
  sure: boolean;
  now: number;
}

export class PhotoTiles {
  private readonly node = document.createElement('div');
  /** The whole Board, small, under everything: a very fast drag never shows a hole. */
  private readonly base: Grid;
  /** The tiles on screen. Everything else in the world stands on their pixels. */
  private front: Grid | null = null;
  /** The tiles of a new zoom. The old ones stay, stretched, until these cover the screen. */
  private next: Grid | null = null;
  /** The Route under the pointer lies on top as a patch of its own. So the tiles leave it out, and a hover paints one small picture. */
  private readonly patch = canvasOf(1, 1).getContext('bitmaprenderer', { alpha: false })!;
  private patched = true;
  /** The state is new in this frame. */
  private fresh = false;
  private state!: PhotoState;
  private hovered: PhotoState['hovered'] = null;
  /** How many tiles the last frame painted. */
  painted = 0;
  private aim = { scale: 0, since: 0 };
  private lastScale = 0;

  constructor(world: HTMLElement, private readonly painter: PhotoPainter) {
    // Four tiles, with the Photo in the middle of them.
    this.base = new Grid({ scale: 0.25, x: 112, y: 250 }, 1, painter);
    this.node.append(this.base.node, this.patch.canvas as HTMLCanvasElement);
    world.append(this.node);
  }

  /** This computer paints a tile in the time that a moving Map leaves. */
  private get quick(): boolean { return tileMs <= MOVING_MS; }

  /** Where the Photo lies in the world, and how many pixels of the world make a CSS pixel. */
  get view(): PhotoView { return this.front!.view; }
  get dpr(): number { return this.front!.dpr; }

  /** The Game or the pointer has changed something. */
  show(state: PhotoState): void {
    const old = this.state;
    this.state = { ...state, hovered: null };
    this.hovered = state.hovered;
    this.patched = false;
    const boxes = old ? this.painter.changes(old, this.state) : [];
    this.fresh = boxes.length > 0;
    if (this.fresh) for (const grid of [this.front, this.next, this.base]) grid?.spoil(boxes);
  }

  /** A picture has arrived. */
  spoil(): void {
    this.patched = false;
    for (const grid of [this.front, this.next, this.base]) grid?.spoil();
  }

  /** Paints a few tiles. `left`: there is more to do. `fresh`: the world stands on other pixels now. `shown`: everything on screen shows the latest state. */
  step(look: Glance): { left: boolean; fresh: boolean; shown: boolean } {
    const { view, goal, width, height, dpr, moving, busy, now } = look;
    if (this.aim.scale !== goal.scale) this.aim = { scale: goal.scale, since: now };
    // Without a graphics card a smooth stretch takes most of a frame. So on a slow computer the tiles are a little rough while the Map zooms, and only then.
    const rendering = !this.quick && moving && view.scale !== this.lastScale ? 'pixelated' : '';
    if (this.node.style.imageRendering !== rendering) this.node.style.imageRendering = rendering;
    this.lastScale = view.scale;
    this.painted = 0;
    const old = this.front;
    if (!this.front) {
      this.front = this.gridFor(goal, dpr);
      this.base.node.after(this.front.node);
      this.settle();
    }
    const start = performance.now();
    const rest = !moving && !busy;
    let until = this.front.empty ? Infinity : start + (!rest ? MOVING_MS : this.quick ? RESTING_MS : CHANGE_MS);
    const time = (tiles: number) => {
      if (this.painted > 0 && performance.now() + tiles * tileMs > until) return false;
      this.painted++;
      return true;
    };
    const paint = (grid: Grid, box: Box, onlyOld = false) => grid.paint(box, this.state, time, onlyOld);
    // A slow computer first shows what else a click has changed. The tiles could not be ready in the same frame.
    const wait = this.fresh && !this.quick && !this.front.empty;
    this.fresh = false;
    // A change comes before new tiles, also while the Map zooms: a train that has landed must stay.
    const behind = wait || [this.front, this.next].some((g) => g && paint(g, g.sight(view, width, height), true));
    if (rest && !this.front.empty) until = start + RESTING_MS;
    let left = true;
    // What can wait does, if one tile takes too long for a frame of a moving Map. While the wheel turns, nobody can tell yet which tiles it will need.
    const calm = !moving || this.quick;
    if (!behind && this.follow(look)) {
      const { next } = this;
      if (next) {
        const there = view.scale === goal.scale;
        if ((calm || there) && !paint(next, next.sight(goal, width, height)) && there && next.covers(next.sight(view, width, height))) this.takeOver();
      } else {
        const sight = this.front.sight(goal, width, height);
        left = paint(this.front, sight);
        if (!left && files.whole && calm) {
          left = paint(this.front, grow(sight, RING));
          if (!left && !moving) left = paint(this.base, { l: 0, t: 0, r: 2 * STEP, b: 2 * STEP });
        }
      }
    }
    if (!behind) for (const grid of [this.front, this.next, this.base]) grid?.show();
    // Without a graphics card a hidden layer costs nothing, and a covered one does while the Map zooms.
    const covered = [this.front, this.next].some((g) => g?.covers(g.sight(view, width, height)));
    this.base.node.style.visibility = covered ? 'hidden' : '';
    const fresh = this.front !== old;
    if (fresh || !this.patched) this.lightHovered();
    return { left, fresh, shown: !behind && covered };
  }

  /** Paints the Route under the pointer, just as its tiles would show it. */
  private lightHovered(): void {
    this.patched = true;
    const canvas = this.patch.canvas as HTMLCanvasElement;
    const state = { ...this.state, hovered: this.hovered };
    const [box] = this.painter.changes(this.state, state);
    canvas.style.display = box ? '' : 'none';
    if (!box) return;
    const { view } = this.front!;
    const at = this.front!.toGrid(box);
    const [l, t] = [Math.floor(at.l), Math.floor(at.t)];
    const part = { l: 0, t: 0, r: Math.ceil(at.r) - l, b: Math.ceil(at.b) - t };
    const desk = new OffscreenCanvas(part.r, part.b);
    this.painter.still(desk.getContext('2d', { alpha: false })!, { ...view, x: view.x - l, y: view.y - t }, part, state);
    [canvas.width, canvas.height] = [part.r, part.b];
    canvas.style.cssText = `position:absolute;left:${l}px;top:${t}px`;
    this.patch.transferFromImageBitmap(desk.transferToImageBitmap());
  }

  /** Starts the tiles of a new zoom when it is known. False while that has to wait. */
  private follow({ view, goal, width, height, dpr, sure, now }: Glance): boolean {
    if (this.front!.fits(goal.scale, dpr)) { this.next?.remove(); this.next = null; return true; }
    if (this.next?.fits(goal.scale, dpr)) return true;
    if (!sure && now - this.aim.since < QUIET_MS) return false;
    if (this.next?.covers(this.next.sight(view, width, height))) this.takeOver();
    this.next?.remove();
    this.next = this.gridFor(goal, dpr);
    // The sharper tiles lie on top.
    if (goal.scale * dpr > this.front!.view.scale) this.front!.node.after(this.next.node); else this.front!.node.before(this.next.node);
    this.settle();
    return true;
  }

  private takeOver(): void {
    this.front!.remove();
    this.front = this.next;
    this.next = null;
    this.settle();
  }

  /** Puts the other grids at the right place on the pixels of the front one. */
  private settle(): void {
    const front = this.front!.view;
    for (const grid of [this.base, this.front, this.next]) {
      if (!grid) continue;
      const { x, y, scale } = grid.view;
      const by = front.scale / scale;
      grid.node.style.transform = grid === this.front ? '' : `translate(${front.x - x * by}px,${front.y - y * by}px) scale(${by})`;
    }
  }

  /** Its pixels fall exactly on the pixels of the screen when the view has come to its goal. */
  private gridFor(goal: PhotoView, dpr: number): Grid {
    const [x, y] = [goal.x * dpr, goal.y * dpr];
    return new Grid({ scale: goal.scale * dpr, x: x - Math.floor(x), y: y - Math.floor(y) }, dpr, this.painter);
  }
}
