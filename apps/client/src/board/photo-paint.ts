// Paints the still part of the Photo board: the Photo, the glow and the bed of
// each Route, the Colour symbols, the standing trains, flags and rings. The
// view decides the sharpness: lines are drawn fresh at screen size, never stretched.
import type { CityId, PlayerId, RouteColor, RouteId } from '@rallare/engine';
import { extraCell, extraSprites, trainSprites, wagonCell } from './baked.js';
import { berthsOf, type Berth, type WagonKind } from './berths.js';
import { LAND_TOP, RAIL_TOP, seatClay } from './content.js';
import type { Layout } from './layout.js';
import { onPhoto, PHOTO } from './photo-camera.js';
import { mixColours } from './photo-colour.js';
import { canvasOf, files, type Picture } from './photo-files.js';
import type { PhotoView } from './photo-view.js';
import { drawSymbol, SYMBOLS } from './symbols.js';
import { alongTrack, TRACK, type Point, type Track } from './tracks.js';

/** What the painter must know. The same words as the props of the Board. */
export interface PhotoState {
  claims: Record<RouteId, PlayerId>;
  colors: Record<PlayerId, string>;
  lit: ReadonlySet<RouteId>;
  selected: RouteId | null;
  hovered: RouteId | null;
  path: ReadonlySet<RouteId>;
  focusCities: ReadonlySet<CityId>;
  lastClaim: RouteId | null;
  marks: { city: CityId; color: string }[];
  /** Routes whose train still falls: the live layer draws those. */
  falling: ReadonlySet<RouteId>;
}

/** A box in Photo pixels. */
export interface Box { l: number; t: number; r: number; b: number }

const GLOW = { lit: '#ffe02e', hovered: '#fff3bd', selected: '#ffffff', path: '#ffb300', last: '#fff6da' };
const DIM = '#a39d8c';
/** How far the soft light reaches, in Board units, and how strong each ring of it is. */
const HALO = [[0.46, 0.07], [0.36, 0.1], [0.27, 0.14], [0.2, 0.18], [0.14, 0.2]] as const;
const FLAG = { x: 0.5, z: -0.34, tall: 1.85 };

/** One Track, ready to draw: everything in Photo pixels. */
interface Rail {
  track: Track;
  color: RouteColor;
  berths: Berth[];
  box: Box;
  /** The closed line round the Track, `out` Board units from its edge. */
  round(out: number): Path2D;
  /** The surface of its Slots. */
  bed: Path2D;
  /** The two long lines where the glow of a Ticket path runs. */
  sides: Path2D[];
}

export class PhotoPainter {
  readonly rails = new Map<RouteId, Rail>();
  /** Every place for a Wagon, the northern ones first, so the nearer ones stand in front. */
  private readonly berths: Berth[];
  private symbols: { size: number; canvas: HTMLCanvasElement } | null = null;
  /** The whole Board as one picture, for a Map that moves. */
  private whole: (Picture & { of: PhotoState; from: Picture | undefined }) | null = null;

  constructor(private readonly layout: Layout) {
    for (const [route, track] of layout.tracks) this.rails.set(route, railOf(track));
    this.berths = [...this.rails.values()].flatMap((r) => r.berths).sort((a, b) => a.z - b.z);
  }

  /**
   * While the Map moves: everything from one picture that was painted before,
   * so a move costs the same with one train and with fifty. `state` must be
   * the same object as long as nothing has changed.
   */
  moving(g: CanvasRenderingContext2D, view: PhotoView, width: number, height: number, dpr: number, state: PhotoState): number {
    const per = view.scale * dpr > 0.5 ? 1 : 0.5;
    const old = this.whole;
    if (!old || old.of !== state || old.per !== per || old.from !== files.photo[0]) {
      const image = old?.per === per ? old.image as HTMLCanvasElement : canvasOf(PHOTO.width * per, PHOTO.height * per);
      this.still(image.getContext('2d', { alpha: false })!, { x: 0, y: 0, scale: per }, PHOTO.width * per, PHOTO.height * per, 1, state);
      this.whole = { image, per, of: state, from: files.photo[0] };
    }
    return this.picture(g, view, dpr, seenBy(view, width, height), this.whole!);
  }

  /** At rest: every line fresh, at the size of the screen. `g` draws in device pixels, `dpr` for each CSS pixel. Returns how many things it drew. */
  still(g: CanvasRenderingContext2D, view: PhotoView, width: number, height: number, dpr: number, state: PhotoState): number {
    const k = view.scale * dpr;
    const seen = seenBy(view, width, height);
    const inSight = (box: Box) => box.l < seen.r && box.r > seen.l && box.t < seen.b && box.b > seen.t;
    const rails = [...this.rails].filter(([, r]) => inSight(r.box));
    const { claims, colors, path, lit, selected, hovered } = state;
    // The smallest Photo that still has a pixel for every pixel of the screen.
    let drawn = this.picture(g, view, dpr, seen, files.photo.filter((p) => p.per >= k).at(-1) ?? files.photo[0]);

    g.setTransform(k, 0, 0, k, view.x * dpr, view.y * dpr);
    const ring = (rail: Rail, from: number, to: number, colour: string, alpha: number) => {
      const shape = new Path2D(rail.round(to));
      shape.addPath(rail.round(from));
      g.globalAlpha = alpha;
      g.fillStyle = colour;
      g.fill(shape, 'evenodd');
      drawn++;
    };
    const glow = (rail: Rail, colour: string, strength: number, halo: number, wider = 0) => {
      for (const [out, alpha] of HALO) if (halo > 0) ring(rail, wider, wider + out * (wider ? 1.25 : 1), colour, alpha * halo * strength);
      ring(rail, -0.01, 0.105 + wider, colour, strength);
    };

    for (const [route, rail] of rails) {
      const owner = claims[route];
      if (owner) {
        // The bed of a claimed Track is its Player's: a dark floor under the train and a line in the Seat colour round it.
        const seat = seatClay(colors[owner]);
        g.globalAlpha = 0.72;
        g.fillStyle = mixColours(seat, '#000000', 0.45);
        g.fill(rail.bed);
        const strength = path.size > 0 && !path.has(route) ? 0.4 : 1;
        if (route !== state.lastClaim) {
          ring(rail, -0.02, 0.135, '#ffe6b3', strength);
          ring(rail, -0.02, 0.095, seat, strength);
        }
      } else if (path.size > 0 && !path.has(route) && route !== hovered) {
        g.globalAlpha = 0.42;
        g.fillStyle = DIM;
        g.fill(rail.bed);
      }
    }
    for (const [route, rail] of rails) {
      const owner = claims[route];
      if (route === selected) glow(rail, GLOW.selected, 1, 1.2);
      else if (path.has(route)) glow(rail, GLOW.path, 1, 1.5, 0.06);
      else if (route === hovered && !owner) glow(rail, GLOW.hovered, lit.has(route) ? 1 : 0.6, 1);
      else if (lit.has(route)) glow(rail, GLOW.lit, path.size > 0 ? 0.4 : 1, 1);
      else if (owner && route === state.lastClaim) glow(rail, mixColours(seatClay(colors[owner]), GLOW.last, 0.4), 0.95, 1.4, 0.04);
    }
    g.globalAlpha = 1;
    for (const city of state.focusCities) this.focusRing(g, city);

    g.setTransform(1, 0, 0, 1, 0, 0);
    for (const [route, rail] of rails) if (!claims[route] && SYMBOLS.includes(rail.color)) drawn += this.symbol(g, view, dpr, rail);

    // When claimed Routes are pointed out, as in the Final scores, the other trains step back.
    const show = [...path].some((route) => claims[route]);
    const standing = this.berths.filter((b) => claims[b.route] && !state.falling.has(b.route) && inSight(this.rails.get(b.route)!.box));
    for (const b of standing) this.shadow(g, view, dpr, b.x, b.z, b.heading);
    for (const b of standing) {
      const seat = seatClay(colors[claims[b.route]!]);
      this.wagon(g, view, dpr, b, RAIL_TOP, show && !path.has(b.route) ? mixColours(seat, DIM, 0.6) : seat);
    }
    drawn += standing.length * 2;

    g.setTransform(k, 0, 0, k, view.x * dpr, view.y * dpr);
    for (const mark of state.marks) this.flag(g, mark.city, mark.color);
    for (const city of state.focusCities) this.beam(g, city);
    g.setTransform(1, 0, 0, 1, 0, 0);
    return drawn;
  }

  /** The Photo, and the wide Table where the Photo ends. */
  private picture(g: CanvasRenderingContext2D, view: PhotoView, dpr: number, seen: Box, photo: Picture | undefined): number {
    const { width, height, table, centre } = PHOTO;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'low';
    /** Draws the part `box` of a picture whose top left corner is the Photo point (left, top). */
    const put = (image: CanvasImageSource, per: number, left: number, top: number, box: Box) => {
      // Only what is on screen: without a graphics card every pixel costs.
      const [l, t, r, b] = [Math.max(box.l, seen.l), Math.max(box.t, seen.t), Math.min(box.r, seen.r), Math.min(box.b, seen.b)];
      if (r <= l || b <= t) return 0;
      g.drawImage(image, (l - left) * per, (t - top) * per, (r - l) * per, (b - t) * per,
        (l * view.scale + view.x) * dpr, (t * view.scale + view.y) * dpr, (r - l) * view.scale * dpr, (b - t) * view.scale * dpr);
      return 1;
    };
    let drawn = 0;
    if (seen.l < 0 || seen.t < 0 || seen.r > width || seen.b > height || !photo) {
      const { scale } = table;
      const wide = (table.width * scale) / 2;
      const high = (table.height * scale) / 2;
      const [l, t, r, b] = [centre.x - wide, centre.y - high, centre.x + wide, centre.y + high];
      if (!photo || !files.table || seen.l < l || seen.t < t || seen.r > r || seen.b > b) {
        g.fillStyle = '#3a2418';
        g.fillRect(0, 0, g.canvas.width, g.canvas.height);
      }
      // Round the Photo, and a little under its edge.
      const e = 3;
      if (files.table) for (const box of [{ l, t, r, b: e }, { l, t: height - e, r, b }, { l, t: 0, r: e, b: height }, { l: width - e, t: 0, r, b: height }]) drawn += put(files.table, 1 / scale, l, t, box);
    }
    if (photo) drawn += put(photo.image, photo.per, 0, 0, { l: 0, t: 0, r: width, b: height });
    return drawn;
  }

  private symbol(g: CanvasRenderingContext2D, view: PhotoView, dpr: number, rail: Rail): number {
    const size = Math.max(6, Math.round(29 * view.scale * dpr));
    if (this.symbols?.size !== size) {
      const canvas = canvasOf(size * SYMBOLS.length, size);
      const s = canvas.getContext('2d')!;
      SYMBOLS.forEach((color, i) => {
        s.setTransform(size / 22, 0, 0, size / 22, i * size + size / 22, size / 22);
        drawSymbol(s, color);
      });
      this.symbols = { size, canvas };
    }
    const from = SYMBOLS.indexOf(rail.color) * size;
    for (const b of rail.berths) {
      const s = onPhoto(b.x, LAND_TOP + 0.17, b.z);
      g.drawImage(this.symbols.canvas, from, 0, size, size, Math.round((s.x * view.scale + view.x) * dpr - size / 2), Math.round((s.y * view.scale + view.y) * dpr - size / 2), size, size);
    }
    return rail.berths.length;
  }

  /** One Wagon with its wheels at height `y`. `size` 1 is a normal train. */
  wagon(g: CanvasRenderingContext2D, view: PhotoView, dpr: number, at: Point & { heading: number; kind: WagonKind }, y: number, colour: string, wide = 1, high = 1): void {
    if (!files.trains) return;
    const { unit, cell: [w, h], anchor } = trainSprites;
    const s = onPhoto(at.x, y, at.z);
    const k = (s.scale / unit) * view.scale * dpr;
    const from = wagonCell(at.kind, at.heading);
    const half = k * Math.max(wide, high) <= 0.5;
    const f = half ? 0.5 : 1;
    g.drawImage(files.trains.wagon(from, colour, half), from.x * f, from.y * f, w * f, h * f,
      (s.x * view.scale + view.x) * dpr - anchor[0] * k * wide, (s.y * view.scale + view.y) * dpr - anchor[1] * k * high, w * k * wide, h * k * high);
  }

  /** The shadow of a Wagon on the ground. */
  shadow(g: CanvasRenderingContext2D, view: PhotoView, dpr: number, x: number, z: number, heading: number, size = 1): void {
    const turns = extraSprites['train-shadow'].frames * 2;
    this.extra(g, view, dpr, 'train-shadow', ((Math.round((heading / (2 * Math.PI)) * turns) % turns) + turns) % (turns / 2), x, RAIL_TOP, z, size);
  }

  extra(g: CanvasRenderingContext2D, view: PhotoView, dpr: number, name: keyof typeof extraSprites, frame: number, x: number, y: number, z: number, size: number): void {
    if (!files.extras) return;
    const { unit, cell: [w, h], anchor } = extraSprites[name];
    const s = onPhoto(x, y, z);
    const k = (s.scale / unit) * view.scale * dpr * size;
    const from = extraCell(name, frame);
    g.drawImage(files.extras, from.x, from.y, w, h, (s.x * view.scale + view.x) * dpr - anchor[0] * k, (s.y * view.scale + view.y) * dpr - anchor[1] * k, w * k, h * k);
  }

  /** A Ticket flag. */
  private flag(g: CanvasRenderingContext2D, city: CityId, colour: string): void {
    const at = this.layout.stations.get(city);
    if (!at) return;
    const foot = onPhoto(at.x + FLAG.x, LAND_TOP, at.z + FLAG.z);
    const top = onPhoto(at.x + FLAG.x, LAND_TOP + FLAG.tall, at.z + FLAG.z);
    const u = foot.scale;
    // Its shadow falls away from the sun, to the east.
    const end = onPhoto(at.x + FLAG.x + 1.5, LAND_TOP, at.z + FLAG.z - 0.6);
    g.lineCap = 'round';
    line(g, foot, end, 'rgba(40,20,30,0.28)', 0.09 * u);
    line(g, foot, top, '#5b3620', 0.13 * u);
    line(g, { x: foot.x - 0.02 * u, y: foot.y }, { x: top.x - 0.02 * u, y: top.y }, '#a9713f', 0.06 * u);
    const cloth = new Path2D(`M${top.x} ${top.y + 0.02 * u}L${top.x + 0.95 * u} ${top.y + 0.3 * u}L${top.x} ${top.y + 0.58 * u}z`);
    g.lineJoin = 'round';
    g.strokeStyle = g.fillStyle = mixColours(colour, '#000000', 0.35);
    g.lineWidth = 0.09 * u;
    g.stroke(cloth);
    g.fillStyle = colour;
    g.fill(cloth);
    // The upper half looks at the sky.
    g.fillStyle = 'rgba(255,246,218,0.3)';
    g.fill(new Path2D(`M${top.x} ${top.y + 0.02 * u}L${top.x + 0.95 * u} ${top.y + 0.3 * u}L${top.x} ${top.y + 0.3 * u}z`));
    g.fillStyle = '#ffd23c';
    g.beginPath();
    g.arc(top.x, top.y - 0.03 * u, 0.11 * u, 0, 7);
    g.fill();
  }

  /** The ring round a City of the Destination ticket the Player points at. */
  private focusRing(g: CanvasRenderingContext2D, city: CityId): void {
    const at = this.layout.stations.get(city);
    if (!at) return;
    for (const [radius, width, colour] of [[0.92, 0.42, 'rgba(255,190,40,0.25)'], [0.92, 0.26, '#ffb30d'], [0.92, 0.09, '#fff3b0']] as const) circle(g, at, radius, width, colour);
  }

  /** A column of light over it. */
  private beam(g: CanvasRenderingContext2D, city: CityId): void {
    const at = this.layout.stations.get(city);
    if (!at) return;
    const foot = onPhoto(at.x, LAND_TOP, at.z);
    const u = foot.scale;
    const high = 3 * u;
    g.save();
    g.globalCompositeOperation = 'lighter';
    // Soft at its sides: a few columns inside each other.
    for (const half of [0.8, 0.62, 0.44, 0.26]) {
      const light = g.createLinearGradient(0, foot.y, 0, foot.y - high);
      light.addColorStop(0, 'rgba(255,205,80,0.13)');
      light.addColorStop(0.5, 'rgba(255,205,80,0.04)');
      light.addColorStop(1, 'rgba(255,205,80,0)');
      g.fillStyle = light;
      g.fill(new Path2D(`M${foot.x - half * u} ${foot.y}L${foot.x - half * 0.75 * u} ${foot.y - high}L${foot.x + half * 0.75 * u} ${foot.y - high}L${foot.x + half * u} ${foot.y}A${half * u} ${half * 0.5 * u} 0 0 1 ${foot.x - half * u} ${foot.y}z`));
    }
    g.restore();
  }
}

/** The part of the Photo on screen. */
const seenBy = (view: PhotoView, width: number, height: number): Box =>
  ({ l: -view.x / view.scale, t: -view.y / view.scale, r: (width - view.x) / view.scale, b: (height - view.y) / view.scale });

/** A flat circle on the land, as the camera sees it. */
export function circle(g: CanvasRenderingContext2D, at: Point, radius: number, width: number, colour: string): void {
  const s = onPhoto(at.x, LAND_TOP + 0.06, at.z);
  g.strokeStyle = colour;
  g.lineWidth = width * s.scale;
  g.beginPath();
  g.ellipse(s.x, s.y, radius * s.scale, radius * s.scale * Math.cos(PHOTO.tilt), 0, 0, 7);
  g.stroke();
}

function line(g: CanvasRenderingContext2D, a: { x: number; y: number }, b: { x: number; y: number }, colour: string, width: number): void {
  g.strokeStyle = colour;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(a.x, a.y);
  g.lineTo(b.x, b.y);
  g.stroke();
}

/** Half the width of a Track, and the radius of its corners. */
const HALF = 0.42;
const CORNER = 0.16;

function railOf(track: Track): Rail {
  // The middle line of the Track, ending where its round corners begin.
  const middle = alongTrack(track, 0.02 - CORNER);
  const flat = (x: number, z: number, y = LAND_TOP + 0.03) => onPhoto(x, y, z);
  const ways = middle.map((p, i) => {
    const a = middle[Math.max(0, i - 1)]!;
    const b = middle[Math.min(middle.length - 1, i + 1)]!;
    return { ...p, way: Math.atan2(b.z - a.z, b.x - a.x) };
  });
  const cache = new Map<number, Path2D>();
  const round = (out: number): Path2D => {
    const old = cache.get(out);
    if (old) return old;
    const r = CORNER + out;
    const core = HALF - CORNER;
    const points: { x: number; y: number }[] = [];
    // Along one side, round the end, and back along the other side.
    for (const [side, list] of [[1, ways], [-1, [...ways].reverse()]] as const) {
      for (const p of list) points.push(flat(p.x - Math.sin(p.way) * (core + r) * side, p.z + Math.cos(p.way) * (core + r) * side));
      const end = list[list.length - 1]!;
      const ahead = side === 1 ? end.way : end.way + Math.PI;
      for (const s of [1, -1]) {
        for (let i = 1; i <= 5; i++) {
          const turn = ahead + (s === 1 ? Math.PI / 2 - (i * Math.PI) / 10 : -((i - 1) * Math.PI) / 10);
          points.push(flat(end.x - Math.sin(ahead) * core * s + Math.cos(turn) * r, end.z + Math.cos(ahead) * core * s + Math.sin(turn) * r));
        }
      }
    }
    const path = new Path2D(`M${points.map((p) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join('L')}z`);
    cache.set(out, path);
    return path;
  };
  const sides = [1, -1].map((side) => new Path2D(`M${ways.map((p) => {
    const s = flat(p.x - Math.sin(p.way) * 0.49 * side, p.z + Math.cos(p.way) * 0.49 * side);
    return `${s.x} ${s.y}`;
  }).join('L')}`));
  const bed = new Path2D();
  for (const s of track.slots) {
    const [c, n] = [Math.cos(s.heading), Math.sin(s.heading)];
    const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => {
      const along = a! * TRACK.slotLength * 0.49;
      const across = b! * 0.29;
      return flat(s.x + c * along - n * across, s.z + n * along + c * across, LAND_TOP + 0.1);
    });
    bed.addPath(new Path2D(`M${corners.map((p) => `${p.x} ${p.y}`).join('L')}z`));
  }
  const spots = middle.map((p) => onPhoto(p.x, LAND_TOP, p.z));
  const reach = 2 * (PHOTO.focal / PHOTO.distance);
  const box = {
    l: Math.min(...spots.map((s) => s.x)) - reach, r: Math.max(...spots.map((s) => s.x)) + reach,
    t: Math.min(...spots.map((s) => s.y)) - reach, b: Math.max(...spots.map((s) => s.y)) + reach,
  };
  return { track, color: track.route.color, berths: berthsOf(track), box, round, bed, sides };
}
