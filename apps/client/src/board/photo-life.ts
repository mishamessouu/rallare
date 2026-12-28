// What moves on the Photo board: trains that fall into their Slots, your train
// over the Route you picked, the light along a Ticket path, a Journey, smoke
// and dust, and the boats, whales, clouds and balloon round the Map.
import type { PlayerId, RouteId } from '@rallare/engine';
import { sound } from '../sound.js';
import { extraCell, extraSprites, type ExtraName } from './baked.js';
import { dropPose, dropTime, type WagonKind } from './berths.js';
import { boats, clouds, LAND_TOP, RAIL_TOP, SEA, seatClay } from './content.js';
import { JOURNEY, JOURNEY_TRAIN } from './journey.js';
import { onPhoto } from './photo-camera.js';
import { files } from './photo-files.js';
import { circle, type Box, type PhotoPainter, type PhotoState } from './photo-paint.js';
import type { PhotoView } from './photo-view.js';
import type { Point } from './tracks.js';

/** What the live layer needs to know to draw one moment. The view is in pixels of the canvas. */
export interface Moment { g: CanvasRenderingContext2D; view: PhotoView; now: number }

interface Puff { x: number; y: number; z: number; go: [number, number, number]; born: number; life: number; size: number; fall: number; colour: string | null }

/** Smoke, dust and confetti: they grow, rise and shrink away, as on the 3D board. */
export class Puffs {
  private live: Puff[] = [];
  get some(): boolean { return this.live.length > 0; }

  private add(x: number, y: number, z: number, go: [number, number, number], size: number, life: number, fall = 0, colour: string | null = null): void {
    if (this.live.length > 160) this.live.shift();
    this.live.push({ x, y, z, go, born: performance.now(), life, size, fall, colour });
  }

  /** A ring of dust where a Wagon lands. */
  dust(x: number, z: number): void {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.28 + Math.random();
      this.add(x + Math.cos(a) * 0.3, RAIL_TOP, z + Math.sin(a) * 0.3, [Math.cos(a) * 1.3, 0.7, Math.sin(a) * 1.3], 0.17 + Math.random() * 0.12, 620);
    }
  }

  smoke(x: number, y: number, z: number, size: number): void {
    this.add(x, y, z, [(Math.random() - 0.3) * 0.5, 1.2 + Math.random() * 0.4, (Math.random() - 0.5) * 0.4], size * (0.8 + Math.random() * 0.5), 1100);
  }

  /** A loco lets off steam. */
  steam(x: number, z: number): void {
    for (let i = 0; i < 6; i++) this.add(x, RAIL_TOP + 1.1, z, [(Math.random() - 0.5) * 1.6, 1.4 + Math.random() * 1.6, (Math.random() - 0.5) * 1.2], 0.22 + Math.random() * 0.14, 1300);
  }

  confetti(x: number, z: number, colour: string): void {
    const colours = [colour, '#ffd23c', '#ffffff', colour, '#ff7a3c'];
    for (let i = 0; i < 34; i++) {
      const a = Math.random() * 6.28;
      const out = 0.8 + Math.random() * 2.6;
      this.add(x, LAND_TOP + 1.2, z, [Math.cos(a) * out, 4 + Math.random() * 4, Math.sin(a) * out], 0.08 + Math.random() * 0.08, 1500, 9, colours[i % colours.length]!);
    }
  }

  /** Where each of them is now, on the Photo. */
  private *now(now: number): Generator<{ p: Puff; x: number; y: number; r: number; u: number }> {
    this.live = this.live.filter((p) => now - p.born < p.life);
    for (const p of this.live) {
      const s = Math.max(0, now - p.born) / 1000;
      const u = Math.max(0, now - p.born) / p.life;
      const slow = p.fall ? s : ((1 - Math.exp(-3 * s)) / 3) * 1.6;
      const at = onPhoto(p.x + p.go[0] * slow, p.y + p.go[1] * slow - 0.5 * p.fall * s * s, p.z + p.go[2] * slow);
      yield { p, x: at.x, y: at.y, u, r: at.scale * p.size * (p.fall ? 1 - u ** 4 : Math.min(1, 0.45 + u * 3) * (1 - u ** 2.4)) };
    }
  }

  boxes(now: number): Box[] {
    return [...this.now(now)].map(({ x, y, r }) => ({ l: x - r - 4, r: x + r + 4, t: y - r - 4, b: y + r + 4 }));
  }

  draw({ g, view, now }: Moment): void {
    const k = view.scale;
    const smoke = extraSprites.smoke;
    const from = extraCell('smoke');
    for (const { p, x, y, r, u } of this.now(now)) {
      const [px, py] = [x * k + view.x, y * k + view.y];
      if (p.colour) {
        // Paper that turns in the air.
        g.fillStyle = p.colour;
        const turn = Math.abs(Math.cos(p.born + u * 14 + p.size * 90));
        g.fillRect(px - r * k, py - r * k * turn, 2 * r * k, 2 * r * k * turn + 0.5);
      } else if (files.extras) {
        const f = (r * k * 1.15) / smoke.unit;
        g.globalAlpha = 0.95 - 0.5 * u;
        g.drawImage(files.extras, from.x, from.y, smoke.cell[0], smoke.cell[1], px - smoke.anchor[0] * f, py - smoke.anchor[1] * f, smoke.cell[0] * f, smoke.cell[1] * f);
        g.globalAlpha = 1;
      }
    }
  }
}

/** The Claim animation: which trains fall now. */
export class Falling {
  private readonly started = new Map<RouteId, number>();
  private readonly down = new Map<RouteId, number>();
  /** Trains that have come to rest, until the still picture shows them. */
  private readonly landed = new Set<RouteId>();
  /** The Routes this Board has seen claimed. */
  private known = new Set<RouteId>();

  constructor(private readonly painter: PhotoPainter, private readonly puffs: Puffs, private readonly onWhole: (route: RouteId) => void) {}

  /** Starts the Claim animation of new Claims. With `still`, their trains just stand there. */
  claim(claims: Record<RouteId, PlayerId>, now: number, still: boolean): void {
    for (const route of Object.keys(claims)) if (!this.known.has(route) && !still) this.started.set(route, now);
    for (const routes of [this.started, this.landed]) for (const route of routes.keys()) if (!claims[route]) routes.delete(route);
    this.known = new Set(Object.keys(claims));
  }

  get routes(): Set<RouteId> { return new Set(this.started.keys()); }

  skip(): void {
    for (const route of this.started.keys()) this.landed.add(route);
    this.started.clear();
    this.down.clear();
  }

  /** The still picture shows every train now. True when one was still drawn here. */
  handOver(): boolean {
    const some = this.landed.size > 0;
    this.landed.clear();
    return some;
  }

  /** Lets the Wagons that touch the rails make their noise and dust. True when a train has come to rest. */
  step(now: number): boolean {
    let rested = false;
    for (const [route, start] of this.started) {
      const berths = this.painter.rails.get(route)?.berths ?? [];
      const before = this.down.get(route) ?? 0;
      const down = berths.filter((b) => dropPose(b.order, now - start)?.down).length;
      this.down.set(route, down);
      for (const b of berths) {
        if (b.order < before || b.order >= down) continue;
        this.puffs.dust(b.x, b.z);
        sound.play('wagon');
        if (b.order === berths.length - 1) this.onWhole(route);
      }
      if (now - start >= dropTime(berths.length)) { this.started.delete(route); this.down.delete(route); this.landed.add(route); rested = true; }
    }
    return rested;
  }

  boxes(): Box[] {
    return [...this.started.keys(), ...this.landed].flatMap((route) => this.painter.rails.get(route)?.berths ?? []).map((b) => around(b, 1.1, 4.4));
  }

  draw({ g, view, now }: Moment, state: PhotoState): void {
    const { painter } = this;
    const poses = [...this.started, ...[...this.landed].map((route) => [route, -Infinity] as const)].flatMap(([route, start]) => (painter.rails.get(route)?.berths ?? []).flatMap((b) => {
      const pose = dropPose(b.order, now - start);
      return pose ? [{ b, pose }] : [];
    })).sort((p, q) => p.b.z - q.b.z);
    for (const { b, pose } of poses) {
      // The shadow is sharp and dark only close to the ground.
      g.globalAlpha = 1 - 0.75 * Math.min(1, pose.lift / 5);
      painter.shadow(g, view, b.x, b.z, b.heading);
    }
    g.globalAlpha = 1;
    for (const { b, pose } of poses) painter.wagon(g, view, b, RAIL_TOP + pose.lift, seatClay(state.colors[state.claims[b.route] ?? '']), pose.wide, pose.high);
  }
}

/** A Journey: a big bright train on a ribbon of light, above the trains that stand on the Routes. */
export class Trip {
  private points: (Point & { far: number })[] = [];
  private length = 0;
  private started = 0;
  private colour = '#ffffff';
  private puffed = 0;
  private ended = false;

  constructor(private readonly painter: PhotoPainter, private readonly puffs: Puffs) {}

  get running(): boolean { return this.points.length > 0; }

  start(points: Point[], colour: string, now: number): void {
    if (points.length < 2) return;
    this.length = 0;
    this.points = points.map((p, i) => {
      const before = points[Math.max(0, i - 1)]!;
      this.length += Math.hypot(p.x - before.x, p.z - before.z);
      return { ...p, far: this.length };
    });
    this.colour = colour;
    this.started = now;
    this.puffed = 0;
    this.ended = false;
  }

  /** The place `far` units along the way. */
  private at(far: number): Point {
    const { points } = this;
    const i = Math.max(1, points.findIndex((p) => p.far >= far));
    const [a, b] = [points[i - 1]!, points[i]!];
    const u = Math.min(1, Math.max(0, (far - a.far) / (b.far - a.far || 1)));
    return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u };
  }

  /** How far the loco has come. */
  private head(now: number): number {
    const u = Math.min(1, (now - this.started) / JOURNEY.ms);
    return u * u * (3 - 2 * u) * this.length;
  }

  boxes(now: number): Box[] {
    if (!this.running) return [];
    const head = this.head(now);
    // Only as far as the light reaches: every pixel costs.
    return [...this.points.filter((p) => p.far < head).map((p) => around(p, 1.8, 3)), around(this.at(head), 4.2, 5.2)];
  }

  /** Draws the train and its light. Ends by itself. */
  draw({ g, view, now }: Moment): void {
    if (!this.running) return;
    const { length, painter } = this;
    const t = (now - this.started) / JOURNEY.ms;
    const over = Math.max(0, (now - this.started - JOURNEY.ms) / JOURNEY.fade);
    if (over >= 1) { this.points = []; return; }
    const u = Math.min(1, t);
    const head = this.head(now);
    const y = RAIL_TOP + JOURNEY.height;
    // The ribbon reaches just in front of the loco.
    const way = [...this.points.filter((p) => p.far < head + 0.4), this.at(Math.min(length, head + 0.4))].map((p) => onPhoto(p.x, y, p.z));
    const k = view.scale;
    g.save();
    g.setTransform(k, 0, 0, k, view.x, view.y);
    g.lineJoin = g.lineCap = 'round';
    const ribbon = new Path2D(`M${way.map((s) => `${s.x} ${s.y}`).join('L')}`);
    for (const [wide, colour, alpha] of [[1.15, '#ffc229', 0.14], [0.9, '#ffc229', 0.22], [0.68, '#ffcc3d', 0.4], [0.42, '#fff5c4', 0.95]] as const) {
      g.globalAlpha = alpha * (1 - over);
      g.strokeStyle = colour;
      g.lineWidth = wide * 44;
      g.stroke(ribbon);
    }
    g.restore();
    const grow = Math.min(1, t * 9) * (1 - over ** 2);
    const step = 1.06 * 1.09 * JOURNEY.size;
    const train = JOURNEY_TRAIN.flatMap((kind: WagonKind, i) => {
      const far = head - i * step;
      if (far < 0) return [];
      const ahead = this.at(Math.min(length, far + 0.3));
      const back = this.at(Math.max(0, far - 0.3));
      const hop = u < 1 ? 0.07 * Math.abs(Math.sin(now * 0.017 - i * 0.9)) : 0;
      return [{ ...this.at(far), heading: Math.atan2(ahead.z - back.z, ahead.x - back.x), kind, hop, loco: i === 0 }];
    });
    g.globalAlpha = (1 - over) * 0.55;
    for (const w of train) painter.shadow(g, view, w.x + 0.9, w.z - 0.4, w.heading, JOURNEY.size * grow);
    g.globalAlpha = 1;
    for (const w of [...train].sort((a, b) => a.z - b.z)) painter.wagon(g, view, w, y + w.hop, this.colour, JOURNEY.size * grow, JOURNEY.size * grow);
    const loco = train[0];
    if (loco && u < 1 && now - this.puffed > 70) {
      this.puffed = now;
      this.puffs.smoke(loco.x + Math.cos(loco.heading) * 0.45, y + 1.7, loco.z + Math.sin(loco.heading) * 0.45, 0.3);
    }
    if (u >= 1 && !this.ended) {
      this.ended = true;
      const end = this.at(length);
      this.puffs.confetti(end.x, end.z, this.colour);
    }
  }
}

/** The light that runs along a Ticket path, and the ripple round its two Cities. */
export function drawPath({ g, view, now }: Moment, painter: PhotoPainter, state: PhotoState, cities: Point[]): void {
  const k = view.scale;
  g.save();
  g.setTransform(k, 0, 0, k, view.x, view.y);
  g.lineCap = 'round';
  g.strokeStyle = '#fff6c2';
  // Three lines on top of each other: a bright middle with soft ends.
  for (const [long, alpha] of [[56, 0.35], [38, 0.45], [20, 0.8]] as const) {
    g.globalAlpha = alpha;
    g.lineWidth = 4.6;
    g.setLineDash([long, 100 - long]);
    g.lineDashOffset = long / 2 - (now / 1000) * 80;
    for (const route of state.path) for (const side of painter.rails.get(route)?.sides ?? []) g.stroke(side);
  }
  g.setLineDash([]);
  const wave = (now / 1000 * 0.55) % 1;
  g.globalAlpha = 0.8 * (1 - wave);
  for (const at of cities) circle(g, at, 1.06 + 1.1 * wave, 0.1, '#ffc22e');
  g.restore();
  // The trains stand in front of the light when it runs round a claimed Route, as in the Final scores.
  for (const route of state.path) {
    const owner = state.claims[route];
    if (owner) for (const b of painter.rails.get(route)?.berths ?? []) painter.wagon(g, view, b, RAIL_TOP, seatClay(state.colors[owner]));
  }
}

/** Your train waits above the Route you picked. */
export function drawWaiting({ g, view, now }: Moment, painter: PhotoPainter, route: RouteId, colour: string): void {
  const berths = [...(painter.rails.get(route)?.berths ?? [])].sort((a, b) => a.z - b.z);
  g.globalAlpha = 0.6;
  for (const b of berths) painter.shadow(g, view, b.x + 0.35, b.z - 0.15, b.heading);
  g.globalAlpha = 1;
  for (const b of berths) painter.wagon(g, view, b, RAIL_TOP + 0.75 + 0.12 * Math.sin(now * 0.0032 - b.order * 0.7), colour);
}

/** The part of the Photo a thing on the land can cover: `wide` units to each side, `tall` units up. */
export function around(p: Point, wide: number, tall: number): Box {
  const s = onPhoto(p.x, LAND_TOP, p.z);
  return { l: s.x - wide * s.scale, r: s.x + (wide + 0.6) * s.scale, t: s.y - Math.max(wide, tall) * s.scale, b: s.y + wide * s.scale };
}

/** One small picture that drifts by itself: where it is at `t` seconds, and how much it leans. */
interface Drifter { name: ExtraName; frame: number; size: number; at(t: number): [x: number, y: number, z: number, lean: number] }

const drifters: Drifter[] = [
  ...boats.map((b, i): Drifter => {
    const phase = b.x + i;
    const whale = b.model === 'whale';
    return {
      name: whale ? 'whale' : 'sailboat',
      frame: boats.filter((o, j) => o.model === b.model && j < i).length,
      size: b.size,
      // Boats sail a slow loop; the whale comes up and dives.
      at: (t) => {
        const sail = whale ? 0 : Math.sin(t * 0.06 + phase) * 1.1;
        return [b.x + Math.cos(b.heading) * sail, SEA + (whale ? 0.07 : 0.03) * Math.sin(t * (whale ? 0.8 : 1.6) + phase), b.z + Math.sin(b.heading) * sail, whale ? 0 : 0.045 * Math.sin(t * 1.4 + phase)];
      },
    };
  }),
  ...clouds.map((c): Drifter => ({ name: 'cloud', frame: 0, size: c.size, at: (t) => [c.x + 0.7 * Math.sin(t * 0.07 + c.z), c.y + 0.1 * Math.sin(t * 0.5 + c.x), c.z, 0] })),
  { name: 'balloon', frame: 0, size: 1.15, at: (t) => [-6.6 + 0.35 * Math.sin(t * 0.13), 2.9 + 0.18 * Math.sin(t * 0.7), 7.9 + 0.25 * Math.sin(t * 0.17), 0.04 * Math.sin(t * 0.7)] },
];

/** Each drifter is its own small canvas that the browser only moves, so the big picture is not painted again. */
export class Drift {
  /** They show finished pictures, as the tiles do (photo-tiles.ts). */
  private readonly nodes: ImageBitmapRenderingContext[];
  /** The size the canvases were painted for. */
  private painted = 0;

  constructor(parent: HTMLElement) {
    this.nodes = drifters.map(() => {
      const el = document.createElement('canvas');
      el.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;will-change:transform;visibility:hidden';
      parent.append(el);
      return el.getContext('bitmaprenderer')!;
    });
  }

  /** Puts all of them where they are at `t` seconds, on a world where the Photo lies at `view`. `sight` is the part of the Photo on screen: outside it nothing moves. */
  place(view: PhotoView, t: number, sight: Box): void {
    if (!files.extras) return;
    const paint = this.painted !== view.scale;
    this.painted = view.scale;
    drifters.forEach((d, i) => {
      const screen = this.nodes[i]!;
      const el = screen.canvas as HTMLCanvasElement;
      const { unit, cell: [w, h], anchor } = extraSprites[d.name];
      const [x, y, z, lean] = d.at(t);
      const s = onPhoto(x, y, z);
      const u = (s.scale / unit) * d.size;
      const [left, top] = [s.x - anchor[0] * u, s.y - anchor[1] * u];
      const k = u * view.scale;
      if (paint) {
        el.width = Math.max(1, Math.ceil(w * k));
        el.height = Math.max(1, Math.ceil(h * k));
        el.style.transformOrigin = `${anchor[0] * k}px ${anchor[1] * k}px`;
        const from = extraCell(d.name, d.frame);
        const desk = new OffscreenCanvas(el.width, el.height);
        const g = desk.getContext('2d')!;
        g.imageSmoothingQuality = 'medium';
        g.drawImage(files.extras!, from.x, from.y, w, h, 0, 0, w * k, h * k);
        screen.transferFromImageBitmap(desk.transferToImageBitmap());
      }
      const visible = left < sight.r && top < sight.b && left + w * u > sight.l && top + h * u > sight.t;
      el.style.visibility = visible ? 'visible' : 'hidden';
      if (visible || paint) el.style.transform = `translate(${(left * view.scale + view.x).toFixed(2)}px,${(top * view.scale + view.y).toFixed(2)}px) rotate(${lean.toFixed(4)}rad)`;
    });
  }
}

/** The middle of the front of a train, where its smoke comes from. */
export const chimneyOf = (painter: PhotoPainter, route: RouteId) => painter.rails.get(route)?.berths.find((b) => b.order === 0) ?? null;
