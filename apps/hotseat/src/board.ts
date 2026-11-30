// The Map as a flat SVG: Cities, and each Route as a Track of Slots.
// The projection follows packages/maps/scripts/svg.ts.
import type { City, GameMap, PlayerId, Route, RouteId } from '@rallare/engine';
import { escapeXml } from '@rallare/maps';

export const WIDTH = 1200;
const MARGIN = 70;
const CITY_GAP = 10;

export const PAINT: Record<string, string> = {
  red: '#d7263d', orange: '#f28c28', yellow: '#f5d327', green: '#2e9e4f', blue: '#2f6fd6',
  purple: '#8e44ad', black: '#222222', white: '#fbfbf7', grey: '#b0b0b0',
};

type Point = { x: number; y: number };
type Box = [number, number, number, number];

interface Geometry {
  height: number;
  at: Map<string, Point>;
  labels: string;
}

const cache = new WeakMap<GameMap, Geometry>();

function geometry(map: GameMap): Geometry {
  const known = cache.get(map);
  if (known) return known;
  const lats = map.cities.map((c) => c.lat);
  const lons = map.cities.map((c) => c.lon);
  // Equirectangular, with longitude shrunk by the cosine of the middle latitude.
  const k = Math.cos((((Math.min(...lats) + Math.max(...lats)) / 2) * Math.PI) / 180);
  const scale = (WIDTH - 2 * MARGIN) / ((Math.max(...lons) - Math.min(...lons)) * k);
  const height = Math.round((Math.max(...lats) - Math.min(...lats)) * scale + 2 * MARGIN);
  const at = new Map<string, Point>(map.cities.map((c) => [c.id, {
    x: MARGIN + (c.lon - Math.min(...lons)) * k * scale,
    y: MARGIN + (Math.max(...lats) - c.lat) * scale,
  }]));
  const g = { height, at, labels: '' };
  g.labels = placeLabels(map, g);
  cache.set(map, g);
  return g;
}

export interface BoardInput {
  map: GameMap;
  claims: Record<RouteId, PlayerId>;
  owners: Record<PlayerId, { color: string; initial: string; name: string }>;
  /** Routes the current Player can claim now. */
  lit: ReadonlySet<RouteId>;
  /** Dim the Routes that are not lit, to make the lit ones stand out. */
  dimUnlit: boolean;
  selected: RouteId | null;
  /** The current Player's Destination tickets, marked on the Map. */
  tickets: { id: string; a: string; b: string; done: boolean; pending: boolean }[];
  ticketColor: string;
}

export function renderBoard(input: BoardInput): string {
  const { map } = input;
  const g = geometry(map);
  const p = (id: string): Point => g.at.get(id) ?? { x: 0, y: 0 };
  const under: string[] = [];
  const tracks: string[] = [];
  const hits: string[] = [];
  for (const r of map.routes) {
    const seg = segment(r, p(r.a), p(r.b));
    const owner = input.claims[r.id];
    const line = (x1: number, y1: number, x2: number, y2: number) =>
      `x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"`;
    const whole = line(seg.x1, seg.y1, seg.x2, seg.y2);
    if (input.selected === r.id) under.push(`<line ${whole} class="selected"/>`);
    else if (input.lit.has(r.id)) under.push(`<line ${whole} class="glow"/>`);
    const slots: string[] = [];
    for (let i = 0; i < r.length; i++) {
      const t0 = i / r.length;
      const t1 = (i + 1) / r.length;
      const gap = 1.6 / seg.d;
      const s = line(seg.x1 + seg.dx * (t0 + gap), seg.y1 + seg.dy * (t0 + gap), seg.x1 + seg.dx * (t1 - gap), seg.y1 + seg.dy * (t1 - gap));
      if (owner) {
        slots.push(`<line ${s} class="wagon-edge"/><line ${s} class="wagon" stroke="${input.owners[owner]?.color ?? '#000'}"/>`);
      } else {
        slots.push(`<line ${s} class="slot-edge"/><line ${s} class="slot" stroke="${PAINT[r.color] ?? '#f0f'}"/>`);
      }
    }
    const dim = !owner && input.dimUnlit && !input.lit.has(r.id) ? ' dim' : '';
    let mark = '';
    if (owner) {
      const o = input.owners[owner];
      const mx = (seg.x1 + seg.x2) / 2;
      const my = (seg.y1 + seg.y2) / 2;
      mark = `<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="8" class="owner" fill="${o?.color ?? '#000'}"/>`
        + `<text x="${mx.toFixed(1)}" y="${(my + 4).toFixed(1)}" class="owner-initial">${escapeXml(o?.initial ?? '?')}</text>`;
    }
    tracks.push(`<g class="track${dim}" data-route-track="${r.id}">${slots.join('')}${mark}</g>`);
    const title = `${cityName(map, r.a)} to ${cityName(map, r.b)}: ${r.length} ${r.color}${owner ? `, claimed by ${input.owners[owner]?.name ?? owner}` : ''}`;
    hits.push(`<line ${whole} class="hit${input.lit.has(r.id) ? ' lit' : ''}" data-route="${r.id}"><title>${escapeXml(title)}</title></line>`);
  }
  // A City on a kept ticket gets a full ring; one only on drawn tickets gets a dashed ring.
  const ticketCities = new Map<string, { ids: string[]; kept: boolean }>();
  for (const t of input.tickets) {
    for (const c of [t.a, t.b]) {
      const known = ticketCities.get(c) ?? { ids: [], kept: false };
      ticketCities.set(c, { ids: [...known.ids, t.id], kept: known.kept || !t.pending });
    }
  }
  const ticketLines = input.tickets.map((t) => {
    const a = p(t.a);
    const b = p(t.b);
    return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" class="ticket-line" data-ticket-line="${t.id}" stroke="${input.ticketColor}"/>`;
  });
  const cities = map.cities.map((c) => {
    const q = p(c.id);
    const mine = ticketCities.get(c.id);
    const ring = mine
      ? `<circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="11" class="ticket-ring${mine.kept ? '' : ' pending'}" stroke="${input.ticketColor}" data-tickets="${mine.ids.join(' ')}"/>`
      : '';
    return `${ring}<circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="6" class="city" data-city="${c.id}"><title>${escapeXml(c.name)}</title></circle>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${g.height}" class="board" role="img" aria-label="${escapeXml(map.name)} Map">
<rect width="100%" height="100%" class="ground"/>
<g>${under.join('')}</g>
<g>${tracks.join('')}</g>
<g>${ticketLines.join('')}</g>
<g>${cities.join('')}</g>
<g class="labels">${g.labels}</g>
<g>${hits.join('')}</g>
</svg>`;
}

function cityName(map: GameMap, id: string): string {
  return map.cities.find((c) => c.id === id)?.name ?? id;
}

/** The drawn part of a Route: between the two City dots, moved aside for a Double route. */
function segment(r: Route, a: Point, b: Point) {
  const dx0 = b.x - a.x;
  const dy0 = b.y - a.y;
  const d0 = Math.hypot(dx0, dy0);
  const side = r.parallel === undefined ? 0 : r.id < r.parallel ? -5.5 : 5.5;
  const ox = (-dy0 / d0) * side;
  const oy = (dx0 / d0) * side;
  const inset = CITY_GAP / d0;
  const x1 = a.x + dx0 * inset + ox;
  const y1 = a.y + dy0 * inset + oy;
  const x2 = b.x - dx0 * inset + ox;
  const y2 = b.y - dy0 * inset + oy;
  return { x1, y1, x2, y2, dx: x2 - x1, dy: y2 - y1, d: Math.hypot(x2 - x1, y2 - y1) };
}

/** Each City name goes in the place, of eight around its dot, that hides the least. */
function placeLabels(map: GameMap, g: Pick<Geometry, 'at' | 'height'>): string {
  const p = (id: string): Point => g.at.get(id) ?? { x: 0, y: 0 };
  const samples: Point[] = map.routes.flatMap((r) => {
    const a = p(r.a);
    const b = p(r.b);
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 3);
    return Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }));
  });
  const placed: Box[] = [];
  return map.cities.map((c: City) => {
    const q = p(c.id);
    const width = c.name.length * 7.6;
    let best = { score: Infinity, x: 0, y: 0, anchor: 'middle', box: [0, 0, 0, 0] as Box };
    for (const [dx, dy] of [[0, -1], [0, 1], [1, 0], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1]] as const) {
      const anchor = dx > 0 ? 'start' : dx < 0 ? 'end' : 'middle';
      const x = q.x + dx * 12;
      const y = q.y + (dy < 0 ? -12 : dy > 0 ? 22 : 5);
      const left = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2;
      const box: Box = [left - 2, y - 13, left + width + 2, y + 4];
      const inside = (s: Point) => s.x >= box[0] && s.x <= box[2] && s.y >= box[1] && s.y <= box[3];
      const off = box[0] < 0 || box[2] > WIDTH || box[1] < 0 || box[3] > g.height;
      const score = samples.filter(inside).length
        + 50 * map.cities.filter((o) => o.id !== c.id && inside(p(o.id))).length
        + 50 * placed.filter((b) => b[0] < box[2] && box[0] < b[2] && b[1] < box[3] && box[1] < b[3]).length
        + (off ? 1000 : 0);
      if (score < best.score) best = { score, x, y, anchor, box };
    }
    placed.push(best.box);
    return `<text x="${best.x.toFixed(1)}" y="${best.y.toFixed(1)}" text-anchor="${best.anchor}" data-label="${c.id}">${escapeXml(c.name)}</text>`;
  }).join('');
}
