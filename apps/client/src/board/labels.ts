// Places City labels on screen so they do not cover each other or a
// Station (docs/pillars.md, pillar 3: every City name readable).
// Greedy: each label tries above its Station, then below, right, left, and
// the four corners, and takes the first place that is free. Pure, so a test can check it.

export interface LabelBox<E = { style: CSSStyleDeclaration; dataset: DOMStringMap }> {
  id: string;
  /** The Station's point on screen, in CSS pixels. */
  x: number;
  y: number;
  w: number;
  h: number;
  el: E;
}

export type Side = 'above' | 'below' | 'right' | 'left' | 'above-left' | 'above-right' | 'below-left' | 'below-right';

export interface Placed<E> extends LabelBox<E> {
  left: number;
  top: number;
  side: Side;
}

const GAP = 4;
/** Space kept free around each label. */
const PAD = 2;

/** `station` is half the size of a Station on screen, kept free of labels. */
export function placeLabels<E>(boxes: LabelBox<E>[], bounds?: { left: number; top: number; right: number; bottom: number }, station = 7): Placed<E>[] {
  // What is already on screen: Stations first, then each placed label. Covering a label is worst.
  const taken: { l: number; t: number; r: number; b: number; weight: number }[] = boxes.map((b) => ({ l: b.x - station, t: b.y - station, r: b.x + station, b: b.y + station, weight: 30 }));
  const placed: Placed<E>[] = [];
  // Place the most crowded labels first, so they get the best places.
  const crowd = (b: LabelBox<E>) => boxes.filter((o) => o !== b && Math.abs(o.x - b.x) < 120 && Math.abs(o.y - b.y) < 50).length;
  const order = [...boxes].sort((a, b) => crowd(b) - crowd(a) || a.x - b.x);
  for (const b of order) {
    const up = b.y - GAP - station - b.h;
    const down = b.y + GAP + station - 2;
    const near: [Side, number, number][] = [
      ['above', b.x - b.w / 2, up],
      ['below', b.x - b.w / 2, down],
      ['right', b.x + station + GAP, b.y - b.h / 2],
      ['left', b.x - station - GAP - b.w, b.y - b.h / 2],
      ['above-right', b.x - station, up],
      ['above-left', b.x + station - b.w, up],
      ['below-right', b.x - station, down],
      ['below-left', b.x + station - b.w, down],
    ];
    // A second ring, one label height further out, before accepting any overlap.
    const far = near.map(([side, l, t]): [Side, number, number] => {
      const dy = side.startsWith('above') ? -b.h * 0.8 : side.startsWith('below') ? b.h * 0.8 : 0;
      const dx = side === 'right' ? b.h : side === 'left' ? -b.h : 0;
      return [side, l + dx, t + dy];
    });
    let best = near[0]!;
    let bestOverlap = Infinity;
    const candidates = [...near, ...far];
    if (bounds) {
      // If the edge blocks both rings, try successive rows near the Station.
      for (let d = b.h + PAD; d < bounds.bottom - bounds.top; d += b.h + PAD) {
        candidates.push(['above', b.x - b.w / 2, up - d], ['below', b.x - b.w / 2, down + d]);
      }
    }
    for (const o of candidates) {
      if (bounds) {
        o[1] = Math.max(bounds.left, Math.min(bounds.right - b.w, o[1]));
        o[2] = Math.max(bounds.top, Math.min(bounds.bottom - b.h, o[2]));
      }
      // A real overlap counts by what it covers. Then the padding, so labels do not touch when there is room.
      const box = { l: o[1], t: o[2], r: o[1] + b.w, b: o[2] + b.h };
      const padded = { l: box.l - PAD, t: box.t - PAD, r: box.r + PAD, b: box.b + PAD };
      const collisions = taken.reduce((n, q) => n + q.weight * area(box, q) + area(padded, q), 0);
      // A distant label can look like it belongs to a different Station.
      const distance = Math.hypot(box.l+b.w/2-b.x, box.t+b.h/2-b.y);
      const overlap = collisions + (bounds ? Math.max(0,distance-b.h*2) : 0);
      if (overlap < bestOverlap) { best = o; bestOverlap = overlap; }
      if (overlap === 0) break;
    }
    taken.push({ l: best[1], t: best[2], r: best[1] + b.w, b: best[2] + b.h, weight: 1000 });
    placed.push({ ...b, side: best[0], left: best[1], top: best[2] });
  }
  return placed;
}

function area(a: { l: number; t: number; r: number; b: number }, q: { l: number; t: number; r: number; b: number }): number {
  const w = Math.min(a.r, q.r) - Math.max(a.l, q.l);
  const h = Math.min(a.b, q.b) - Math.max(a.t, q.t);
  return w > 0 && h > 0 ? w * h : 0;
}
