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

/** Draws on a canvas, in the page or not. */
export type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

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
  /** The ring round the Track, from one distance to another from its edge, in Board units. Fill it with 'evenodd'. */
  ring(from: number, to: number): Path2D;
  /** The surface of its Slots. */
  bed: Path2D;
  /** The two long lines where the glow of a Ticket path runs. */
  sides: Path2D[];
}

/** All that decides how one Route is drawn: two equal looks give the same picture. */
interface Look {
  bed: [colour: string, alpha: number] | null;
  /** The line in the Seat colour round a claimed Track. */
  edge: [colour: string, strength: number] | null;
  glow: [colour: string, strength: number, halo: number, wider: number] | null;
  symbol: boolean;
  /** The colour of the train that stands there. */
  train: string | null;
}

export class PhotoPainter {
  readonly rails = new Map<RouteId, Rail>();
  /** Every place for a Wagon, the northern ones first, so the nearer ones stand in front. */
  private readonly berths: Berth[];
  /** The Colour symbols, for each size in use. */
  private readonly symbols = new Map<number, HTMLCanvasElement>();
  private readonly looks = new WeakMap<PhotoState, Map<RouteId, Look>>();

  constructor(private readonly layout: Layout) {
    for (const [route, track] of layout.tracks) this.rails.set(route, railOf(track));
    this.berths = [...this.rails.values()].flatMap((r) => r.berths).sort((a, b) => a.z - b.z);
  }

  /** The parts of the Photo that look different in another state. */
  changes(old: PhotoState, state: PhotoState): Box[] {
    const [a, b] = [this.looksIn(old), this.looksIn(state)];
    const same = (route: RouteId) => JSON.stringify(a.get(route)) === JSON.stringify(b.get(route));
    const city = (s: PhotoState, id: CityId) => `${s.focusCities.has(id)} ${s.marks.filter((m) => m.city === id).map((m) => m.color).join()}`;
    return [
      ...[...this.rails].filter(([route]) => !same(route)).map(([, rail]) => rail.box),
      ...[...this.layout.stations].filter(([id]) => city(old, id) !== city(state, id)).map(([, at]) => cityBox(at)),
    ];
  }

  private looksIn(state: PhotoState): Map<RouteId, Look> {
    let looks = this.looks.get(state);
    if (!looks) {
      // When claimed Routes are pointed out, as in the Final scores, the other trains step back.
      const show = [...state.path].some((route) => state.claims[route]);
      looks = new Map([...this.rails].map(([route, rail]) => [route, lookOf(route, rail, state, show)]));
      this.looks.set(state, looks);
    }
    return looks;
  }

  /**
   * Paints `part` of a canvas and nothing outside it. `view` says where the
   * Photo lies on the canvas. All in pixels of the canvas, as everywhere in
   * this class. Every line is drawn fresh at this size.
   */
  still(g: Pen, view: PhotoView, part: Box, state: PhotoState): void {
    const { scale: k, x, y } = view;
    const seen = { l: (part.l - x) / k, t: (part.t - y) / k, r: (part.r - x) / k, b: (part.b - y) / k };
    const inSight = (box: Box) => box.l < seen.r && box.r > seen.l && box.t < seen.b && box.b > seen.t;
    const looks = this.looksIn(state);
    const rails = [...this.rails].filter(([, r]) => inSight(r.box)).map(([route, rail]) => ({ rail, look: looks.get(route)! }));
    const cityAt = (city: CityId) => { const at = this.layout.stations.get(city); return at && inSight(cityBox(at)) ? at : null; };
    const focus = [...state.focusCities].flatMap((city) => cityAt(city) ?? []);

    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.beginPath();
    g.rect(part.l, part.t, part.r - part.l, part.b - part.t);
    g.clip();
    // The smallest Photo that still has a pixel for every pixel of the screen. A little more than
    // the part: at the edge of what it draws, the browser has no neighbour to mix a pixel with.
    const more = 4 / Math.min(k, 0.25);
    this.picture(g, view, { l: seen.l - more, t: seen.t - more, r: seen.r + more, b: seen.b + more }, files.photo.filter((p) => p.per >= k).at(-1) ?? files.photo[0]!);
    // The first picture of all: soon, and without trains and symbols that would stand on nothing.
    if (!files.whole) { g.restore(); return; }

    g.setTransform(k, 0, 0, k, x, y);
    const ring = (rail: Rail, from: number, to: number, colour: string, alpha: number) => {
      g.globalAlpha = alpha;
      g.fillStyle = colour;
      g.fill(rail.ring(from, to), 'evenodd');
    };
    for (const { rail, look: { bed, edge } } of rails) {
      if (bed) {
        [g.fillStyle, g.globalAlpha] = bed;
        g.fill(rail.bed);
      }
      if (edge) {
        ring(rail, -0.02, 0.135, '#ffe6b3', edge[1]);
        ring(rail, -0.02, 0.095, ...edge);
      }
    }
    for (const { rail, look: { glow } } of rails) {
      if (!glow) continue;
      const [colour, strength, halo, wider] = glow;
      for (const [out, alpha] of HALO) ring(rail, wider, wider + out * (wider ? 1.25 : 1), colour, alpha * halo * strength);
      ring(rail, -0.01, 0.105 + wider, colour, strength);
    }
    g.globalAlpha = 1;
    for (const at of focus) this.focusRing(g, at);

    g.setTransform(1, 0, 0, 1, 0, 0);
    for (const { rail, look } of rails) if (look.symbol) this.symbol(g, view, rail);

    const standing = this.berths.filter((b) => looks.get(b.route)!.train && inSight(this.rails.get(b.route)!.box));
    for (const b of standing) this.shadow(g, view, b.x, b.z, b.heading);
    for (const b of standing) this.wagon(g, view, b, RAIL_TOP, looks.get(b.route)!.train!);

    g.setTransform(k, 0, 0, k, x, y);
    for (const mark of state.marks) { const at = cityAt(mark.city); if (at) this.flag(g, at, mark.color); }
    for (const at of focus) this.beam(g, at);
    g.restore();
  }

  /** The Photo, and the wide Table where the Photo ends. */
  private picture(g: Pen, view: PhotoView, seen: Box, photo: Picture): void {
    const { width, height, table, centre } = PHOTO;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'low';
    /** Draws the part `box` of a picture whose top left corner is the Photo point (left, top). */
    const put = (image: CanvasImageSource, per: number, left: number, top: number, box: Box) => {
      // Only what is on screen: without a graphics card every pixel costs.
      const [l, t, r, b] = [Math.max(box.l, seen.l), Math.max(box.t, seen.t), Math.min(box.r, seen.r), Math.min(box.b, seen.b)];
      if (r <= l || b <= t) return;
      g.drawImage(image, (l - left) * per, (t - top) * per, (r - l) * per, (b - t) * per,
        l * view.scale + view.x, t * view.scale + view.y, (r - l) * view.scale, (b - t) * view.scale);
    };
    if (seen.l < 0 || seen.t < 0 || seen.r > width || seen.b > height) {
      const { scale } = table;
      const wide = (table.width * scale) / 2;
      const high = (table.height * scale) / 2;
      const [l, t, r, b] = [centre.x - wide, centre.y - high, centre.x + wide, centre.y + high];
      if (!files.table || seen.l < l || seen.t < t || seen.r > r || seen.b > b) {
        g.fillStyle = '#3a2418';
        g.fillRect(0, 0, g.canvas.width, g.canvas.height);
      }
      // Round the Photo, and a little under its edge.
      const e = 3;
      if (files.table) for (const box of [{ l, t, r, b: e }, { l, t: height - e, r, b }, { l, t: 0, r: e, b: height }, { l: width - e, t: 0, r, b: height }]) put(files.table, 1 / scale, l, t, box);
    }
    put(photo.image, photo.per, 0, 0, { l: 0, t: 0, r: width, b: height });
  }

  private symbol(g: Pen, view: PhotoView, rail: Rail): void {
    const size = Math.max(6, Math.round(29 * view.scale));
    let all = this.symbols.get(size);
    if (!all) {
      all = canvasOf(size * SYMBOLS.length, size);
      const s = all.getContext('2d')!;
      SYMBOLS.forEach((color, i) => {
        s.setTransform(size / 22, 0, 0, size / 22, i * size + size / 22, size / 22);
        drawSymbol(s, color);
      });
      this.symbols.set(size, all);
    }
    const from = SYMBOLS.indexOf(rail.color) * size;
    for (const b of rail.berths) {
      const s = onPhoto(b.x, LAND_TOP + 0.17, b.z);
      g.drawImage(all, from, 0, size, size, Math.round(s.x * view.scale + view.x - size / 2), Math.round(s.y * view.scale + view.y - size / 2), size, size);
    }
  }

  /** One Wagon with its wheels at height `y`. `size` 1 is a normal train. */
  wagon(g: Pen, view: PhotoView, at: Point & { heading: number; kind: WagonKind }, y: number, colour: string, wide = 1, high = 1): void {
    if (!files.trains) return;
    const { unit, cell: [w, h], anchor } = trainSprites;
    const s = onPhoto(at.x, y, at.z);
    const k = (s.scale / unit) * view.scale;
    const from = wagonCell(at.kind, at.heading);
    const half = k * Math.max(wide, high) <= 0.5;
    g.drawImage(files.trains.wagon(from, colour, half), s.x * view.scale + view.x - anchor[0] * k * wide, s.y * view.scale + view.y - anchor[1] * k * high, w * k * wide, h * k * high);
  }

  /** The shadow of a Wagon on the ground. */
  shadow(g: Pen, view: PhotoView, x: number, z: number, heading: number, size = 1): void {
    const turns = extraSprites['train-shadow'].frames * 2;
    this.extra(g, view, 'train-shadow', ((Math.round((heading / (2 * Math.PI)) * turns) % turns) + turns) % (turns / 2), x, RAIL_TOP, z, size);
  }

  extra(g: Pen, view: PhotoView, name: keyof typeof extraSprites, frame: number, x: number, y: number, z: number, size: number): void {
    if (!files.extras) return;
    const { unit, cell: [w, h], anchor } = extraSprites[name];
    const s = onPhoto(x, y, z);
    const k = (s.scale / unit) * view.scale * size;
    const from = extraCell(name, frame);
    g.drawImage(files.extras, from.x, from.y, w, h, s.x * view.scale + view.x - anchor[0] * k, s.y * view.scale + view.y - anchor[1] * k, w * k, h * k);
  }

  /** A Ticket flag. */
  private flag(g: Pen, at: Point, colour: string): void {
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
  private focusRing(g: Pen, at: Point): void {
    for (const [radius, width, colour] of [[0.92, 0.42, 'rgba(255,190,40,0.25)'], [0.92, 0.26, '#ffb30d'], [0.92, 0.09, '#fff3b0']] as const) circle(g, at, radius, width, colour);
  }

  /** A column of light over it. */
  private beam(g: Pen, at: Point): void {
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

function lookOf(route: RouteId, rail: Rail, state: PhotoState, show: boolean): Look {
  const { claims, colors, path, lit, lastClaim } = state;
  const owner = claims[route];
  const hovered = route === state.hovered;
  const onPath = path.has(route);
  const aside = path.size > 0 && !onPath;
  const seat = seatClay(colors[owner ?? '']);
  const last = Boolean(owner) && route === lastClaim;
  return {
    // The bed of a claimed Track is its Player's: a dark floor under the train and a line in the Seat colour round it.
    bed: owner ? [mixColours(seat, '#000000', 0.45), 0.72] : aside && !hovered ? [DIM, 0.42] : null,
    edge: owner && !last ? [seat, aside ? 0.4 : 1] : null,
    glow: route === state.selected ? [GLOW.selected, 1, 1.2, 0]
      : onPath ? [GLOW.path, 1, 1.5, 0.06]
      : hovered && !owner ? [GLOW.hovered, lit.has(route) ? 1 : 0.6, 1, 0]
      : lit.has(route) ? [GLOW.lit, path.size > 0 ? 0.4 : 1, 1, 0]
      : last ? [mixColours(seat, GLOW.last, 0.4), 0.95, 1.4, 0.04] : null,
    symbol: !owner && SYMBOLS.includes(rail.color),
    train: owner && !state.falling.has(route) ? (show && !onPath ? mixColours(seat, DIM, 0.6) : seat) : null,
  };
}

/** What a flag with its shadow, a ring and a column of light can cover. */
function cityBox(at: Point): Box {
  const s = onPhoto(at.x, LAND_TOP, at.z);
  return { l: s.x - 1.4 * s.scale, r: s.x + 2.4 * s.scale, t: s.y - 3.4 * s.scale, b: s.y + 1.4 * s.scale };
}

/** A flat circle on the land, as the camera sees it. */
export function circle(g: Pen, at: Point, radius: number, width: number, colour: string): void {
  const s = onPhoto(at.x, LAND_TOP + 0.06, at.z);
  g.strokeStyle = colour;
  g.lineWidth = width * s.scale;
  g.beginPath();
  g.ellipse(s.x, s.y, radius * s.scale, radius * s.scale * Math.cos(PHOTO.tilt), 0, 0, 7);
  g.stroke();
}

function line(g: Pen, a: { x: number; y: number }, b: { x: number; y: number }, colour: string, width: number): void {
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
  /** The closed line round the Track, `out` Board units from its edge. */
  const round = (out: number): Path2D => {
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
    return new Path2D(`M${points.map((p) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join('L')}z`);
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
  const rings = new Map<string, Path2D>();
  const ring = (from: number, to: number): Path2D => {
    const key = `${from} ${to}`;
    let shape = rings.get(key);
    if (!shape) {
      shape = new Path2D(round(to));
      shape.addPath(round(from));
      rings.set(key, shape);
    }
    return shape;
  };
  return { track, color: track.route.color, berths: berthsOf(track), box, ring, bed, sides };
}
