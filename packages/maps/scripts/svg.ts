// Draws a Map as an SVG picture for review, and reports what makes it hard to read:
// Routes that cross, and Routes that pass close to a City they do not stop at.
// Run from the repo root:
//   npm run svg -w @rallare/maps                    (us.json to us.svg)
//   npm run svg -w @rallare/maps -- IN.json OUT.svg
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { City, GameMap, Route } from '@rallare/engine';
import { escapeXml } from '../src/xml.ts';

const WIDTH = 1200;
const MARGIN = 80;
const NEAR_CITY_PX = 12;
const PAINT: Record<string, string> = {
  red: '#d7263d', orange: '#f28c28', yellow: '#f5d327', green: '#2e9e4f', blue: '#2f6fd6',
  purple: '#8e44ad', black: '#222222', white: '#fbfbf7', grey: '#a3a3a3',
};

const cwd = process.env.INIT_CWD ?? '.';
const input = process.argv[2] ? resolve(cwd, process.argv[2]) : new URL('../us.json', import.meta.url);
const output = process.argv[3] ? resolve(cwd, process.argv[3]) : new URL('../us.svg', import.meta.url);
const map = JSON.parse(readFileSync(input, 'utf8')) as GameMap;

// An equirectangular projection, with longitude shrunk by the cosine of the middle latitude.
const lats = map.cities.map((c) => c.lat);
const lons = map.cities.map((c) => c.lon);
const k = Math.cos((((Math.min(...lats) + Math.max(...lats)) / 2) * Math.PI) / 180);
const spanX = (Math.max(...lons) - Math.min(...lons)) * k;
const spanY = Math.max(...lats) - Math.min(...lats);
const scale = (WIDTH - 2 * MARGIN) / spanX;
const height = Math.round(spanY * scale + 2 * MARGIN);
type Point = { x: number; y: number };
const at = new Map<string, Point>(map.cities.map((c: City) => [c.id, {
  x: MARGIN + (c.lon - Math.min(...lons)) * k * scale,
  y: MARGIN + (Math.max(...lats) - c.lat) * scale,
}]));
const point = (id: string): Point => at.get(id) ?? { x: 0, y: 0 };

type Box = [number, number, number, number];
const placed: Box[] = [];
// Points every 3 px along each Route, so a label can count how much Route it would hide.
const samples: Point[] = map.routes.flatMap((r) => {
  const a = point(r.a);
  const b = point(r.b);
  const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 3);
  return Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }));
});

const parts: string[] = [];
for (const r of map.routes) {
  const a = point(r.a);
  const b = point(r.b);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  // The two Routes of a Double route sit side by side.
  const side = r.parallel === undefined ? 0 : r.id < r.parallel ? -4.5 : 4.5;
  const ox = (-dy / d) * side;
  const oy = (dx / d) * side;
  // Leave room around each City dot, then split the rest into one dash per Slot.
  const inset = 9 / d;
  const x1 = a.x + dx * inset + ox;
  const y1 = a.y + dy * inset + oy;
  const x2 = b.x - dx * inset + ox;
  const y2 = b.y - dy * inset + oy;
  const slot = (d - 18) / r.length;
  const line = `x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"`;
  parts.push(`<line ${line} stroke="#3b3b3b" stroke-width="7"/>`);
  parts.push(`<line ${line} stroke="${PAINT[r.color] ?? '#ff00ff'}" stroke-width="5" `
    + `stroke-dasharray="${(slot - 2).toFixed(1)} 2"><title>${escapeXml(`${r.id} ${r.a} to ${r.b}, ${r.length}, ${r.color}`)}</title></line>`);
}
for (const c of map.cities) {
  const p = point(c.id);
  parts.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="6" fill="#fff" stroke="#222" stroke-width="2"/>`);
  parts.push(labelFor(c, p));
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${height}" width="${WIDTH}" height="${height}">
<rect width="100%" height="100%" fill="#efe9dc"/>
<style>text{font:600 14px sans-serif;text-anchor:middle;fill:#222;paint-order:stroke;stroke:#efe9dc;stroke-width:4px}</style>
<text x="${MARGIN}" y="30" style="text-anchor:start;font-size:18px">${escapeXml(map.name)}: ${map.cities.length} Cities, ${map.routes.length} Routes. Generated from the Map file by scripts/svg.ts.</text>
${parts.join('\n')}
</svg>
`;
writeFileSync(output, svg);

// Readability report. Double routes count once.
const single = map.routes.filter((r) => r.parallel === undefined || r.id < r.parallel);
const crossings: string[] = [];
for (const [i, r] of single.entries()) {
  for (const s of single.slice(i + 1)) {
    if ([r.a, r.b].some((c) => c === s.a || c === s.b)) continue;
    if (cross(point(r.a), point(r.b), point(s.a), point(s.b))) crossings.push(`${label(r)} x ${label(s)}`);
  }
}
const near: string[] = [];
for (const r of single) {
  for (const c of map.cities) {
    if (c.id === r.a || c.id === r.b) continue;
    const gap = distanceToSegment(point(c.id), point(r.a), point(r.b));
    if (gap < NEAR_CITY_PX) near.push(`${label(r)} passes ${gap.toFixed(0)} px from ${c.id}`);
  }
}
console.log(`Wrote ${output instanceof URL ? output.pathname : output} (${WIDTH} x ${height})`);
console.log(`Crossings: ${crossings.length}${crossings.map((x) => `\n  ${x}`).join('')}`);
console.log(`Routes near a City they do not stop at: ${near.length}${near.map((x) => `\n  ${x}`).join('')}`);

// Put each City name in the place, of eight around its dot, that covers the least:
// no Route, no other City, no label placed before it, and nothing off the picture.
function labelFor(c: City, p: Point): string {
  const width = c.name.length * 8.2;
  let best = { score: Infinity, x: 0, y: 0, anchor: 'middle', box: [0, 0, 0, 0] as Box };
  for (const [dx, dy] of [[0, -1], [0, 1], [1, 0], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1]] as const) {
    const anchor = dx > 0 ? 'start' : dx < 0 ? 'end' : 'middle';
    const x = p.x + dx * 11;
    const y = p.y + (dy < 0 ? -11 : dy > 0 ? 21 : 5);
    const left = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2;
    const box: Box = [left - 2, y - 13, left + width + 2, y + 4];
    const inside = (q: Point) => q.x >= box[0] && q.x <= box[2] && q.y >= box[1] && q.y <= box[3];
    const off = box[0] < 0 || box[2] > WIDTH || box[1] < 40 || box[3] > height;
    const score = samples.filter(inside).length
      + 50 * map.cities.filter((o) => o.id !== c.id && inside(point(o.id))).length
      + 50 * placed.filter((b) => b[0] < box[2] && box[0] < b[2] && b[1] < box[3] && box[1] < b[3]).length
      + (off ? 1000 : 0);
    if (score < best.score) best = { score, x, y, anchor, box };
  }
  placed.push(best.box);
  return `<text x="${best.x.toFixed(1)}" y="${best.y.toFixed(1)}" style="text-anchor:${best.anchor}">${escapeXml(c.name)}</text>`;
}

function label(r: Route): string {
  return `${r.a}-${r.b}`;
}

function cross(p: Point, q: Point, r: Point, s: Point): boolean {
  const turn = (a: Point, b: Point, c: Point) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  return turn(p, q, r) !== turn(p, q, s) && turn(r, s, p) !== turn(r, s, q);
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
