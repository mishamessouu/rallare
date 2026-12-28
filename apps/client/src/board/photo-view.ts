// Which part of the Photo is on screen, and how it moves and zooms. Pure math,
// so a test can check it. All sizes are CSS pixels, all Photo points Photo pixels.
import type { Place } from './Board.js';
import type { Rect } from './camera.js';
import { LAND_TOP } from './content.js';
import { onPhoto, PHOTO } from './photo-camera.js';
import { VIEWS, viewPoints, type ViewId } from './views.js';

/** Photo point p is on screen at `p * scale + (x, y)`. */
export interface PhotoView { x: number; y: number; scale: number }

/** The closest look: further in, the Photo gets soft. */
const CLOSEST = 1.8;
/** Photo pixels for one Board unit in the middle of the Map. */
const UNIT = PHOTO.focal / PHOTO.distance;

/** Where the wooden tray round the sea begins and ends, about half way down. */
const BOARD = { left: 170, right: 3040 };

/** The biggest picture that shows all of a view inside the free part of the screen. */
export function fitView(id: ViewId, width: number, height: number, free: Rect): PhotoView {
  const { fill } = VIEWS[id];
  const roomX = Math.max(120, free.right - free.left) * fill;
  // Room for the names of the northern Cities.
  const top = free.top + Math.min(20, height * 0.02);
  const roomY = Math.max(120, free.bottom - top) * fill;
  // A little sea in front of the coast, and room for a mountain behind it.
  const spots = viewPoints(id).flatMap((p) => [onPhoto(p.x, LAND_TOP - 1, p.z), onPhoto(p.x, LAND_TOP + 0.5, p.z)]);
  const xs = spots.map((s) => s.x);
  const ys = spots.map((s) => s.y);
  const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const fit = Math.min(roomX / (r - l), roomY / (b - t));
  // A part of the country must look closer than the whole, even if a low screen then cuts a little of its sea.
  const scale = Math.min(CLOSEST, id === 'full' || id === 'top' ? fit : Math.max(fit, 1.4 * fitView('full', width, height, free).scale));
  let x = (free.left + free.right) / 2 - ((l + r) / 2) * scale;
  // A view of the coast shows the country beside it, not the empty Table.
  if ((BOARD.right - BOARD.left) * scale > width) x = clamp(x, width - BOARD.right * scale, -BOARD.left * scale);
  return { scale, x, y: (top + free.bottom) / 2 - ((t + b) / 2) * scale };
}

/** The same Photo point stays under the screen point (x, y), as on every online map. */
export function zoomAt(v: PhotoView, x: number, y: number, factor: number, whole: PhotoView): PhotoView {
  const scale = clamp(v.scale * factor, whole.scale / 1.12, Math.max(CLOSEST, whole.scale));
  const f = scale / v.scale;
  return { scale, x: x - (x - v.x) * f, y: y - (y - v.y) * f };
}

/** Keeps the Map on screen: the closer the view, the further it may move from the middle of the whole Map. */
export function keepOnMap(v: PhotoView, whole: PhotoView, free: Rect): PhotoView {
  const cx = (free.left + free.right) / 2;
  const cy = (free.top + free.bottom) / 2;
  const room = clamp(1.25 - whole.scale / v.scale, 0.06, 1) * UNIT;
  const middle = { x: (cx - whole.x) / whole.scale, y: (cy - whole.y) / whole.scale };
  const px = clamp((cx - v.x) / v.scale, middle.x - 27 * room, middle.x + 27 * room);
  const py = clamp((cy - v.y) / v.scale, middle.y - 15 * room, middle.y + 15 * room);
  return { scale: v.scale, x: cx - px * v.scale, y: cy - py * v.scale };
}

/** From one view to another. Zoom grows by the same factor each moment, round the one point that stays where it is. */
export function mixViews(a: PhotoView, b: PhotoView, t: number): PhotoView {
  if (t >= 1) return b;
  const scale = a.scale * (b.scale / a.scale) ** t;
  const u = Math.abs(b.scale - a.scale) < 1e-4 * a.scale ? t : (scale - a.scale) / (b.scale - a.scale);
  return { scale, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
}

/** The view that shows a place of the 3D board where it was and as big as it was. */
export function viewOf({ x, z, left, top, unit }: Place): PhotoView {
  const at = onPhoto(x, LAND_TOP, z);
  const scale = Math.min(CLOSEST, unit / at.scale);
  return { scale, x: left - at.x * scale, y: top - at.y * scale };
}

/** True when nobody can see the difference. */
export const sameView = (a: PhotoView, b: PhotoView) =>
  Math.abs(a.x - b.x) < 0.3 && Math.abs(a.y - b.y) < 0.3 && Math.abs(a.scale / b.scale - 1) < 0.0004;

/** The front page: a very slow look over the country, close enough to see every tree. `t` is in seconds. */
export function drift(t: number, free: Rect): PhotoView {
  const wide = free.right - free.left;
  const tall = free.bottom - free.top;
  const scale = Math.min(1.15, Math.max(wide / 1500, tall / 1250));
  const at = onPhoto(2 + 7 * Math.sin(t * 0.024 - 0.4), LAND_TOP, 0.8 + 3 * Math.sin(t * 0.031 + 0.4));
  return { scale, x: (free.left + free.right) / 2 - at.x * scale, y: (free.top + free.bottom) / 2 - at.y * scale };
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}
