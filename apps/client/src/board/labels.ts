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

const GAP = 7;
/** Space kept free around each label. */
const PAD = 2;
/** Half the size of a Station on screen, kept free of labels. */
const STATION = 7;

export function placeLabels<E>(boxes: LabelBox<E>[]): Placed<E>[] {
  // What is already on screen: Stations first, then each placed label. Covering a label is worst.
  const taken: { l: number; t: number; r: number; b: number; weight: number }[] = boxes.map((b) => ({ l: b.x - STATION, t: b.y - STATION, r: b.x + STATION, b: b.y + STATION, weight: 30 }));
  const placed: Placed<E>[] = [];
  // Place the most crowded labels first, so they get the best places.
  const crowd = (b: LabelBox<E>) => boxes.filter((o) => o !== b && Math.abs(o.x - b.x) < 120 && Math.abs(o.y - b.y) < 50).length;
  const order = [...boxes].sort((a, b) => crowd(b) - crowd(a) || a.x - b.x);
  for (const b of order) {
    const up = b.y - GAP - STATION - b.h;
    const down = b.y + GAP + STATION - 2;
    const near: [Side, number, number][] = [
      ['above', b.x - b.w / 2, up],
      ['below', b.x - b.w / 2, down],
      ['right', b.x + STATION + GAP, b.y - b.h / 2],
      ['left', b.x - STATION - GAP - b.w, b.y - b.h / 2],
      ['above-right', b.x - STATION, up],
      ['above-left', b.x + STATION - b.w, up],
      ['below-right', b.x - STATION, down],
      ['below-left', b.x + STATION - b.w, down],
    ];
    // A second ring, one label height further out, before accepting any overlap.
    const far = near.map(([side, l, t]): [Side, number, number] => {
      const dy = side.startsWith('above') ? -b.h * 0.8 : side.startsWith('below') ? b.h * 0.8 : 0;
      const dx = side === 'right' ? b.h : side === 'left' ? -b.h : 0;
      return [side, l + dx, t + dy];
    });
    let best = near[0]!;
    let bestOverlap = Infinity;
    for (const o of [...near, ...far]) {
      // A real overlap counts by what it covers. Then the padding, so labels do not touch when there is room.
      const box = { l: o[1], t: o[2], r: o[1] + b.w, b: o[2] + b.h };
      const padded = { l: box.l - PAD, t: box.t - PAD, r: box.r + PAD, b: box.b + PAD };
      const overlap = taken.reduce((n, q) => n + q.weight * area(box, q) + area(padded, q), 0);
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
