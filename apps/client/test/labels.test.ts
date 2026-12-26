// Pillar 3: City labels never cover each other, even where Cities crowd.
import { describe, expect, it } from 'vitest';
import { placeLabels, type LabelBox } from '../src/board/labels.js';

const box = (id: string, x: number, y: number, w = 90, h = 20): LabelBox<null> => ({ id, x, y, w, h, el: null });
const overlap = (a: { left: number; top: number; w: number; h: number }, b: typeof a) =>
  a.left < b.left + b.w && b.left < a.left + a.w && a.top < b.top + b.h && b.top < a.top + a.h;

describe('placeLabels', () => {
  it('puts a lone label above its Station', () => {
    const [p] = placeLabels([box('a', 200, 200)]);
    expect(p?.side).toBe('above');
    expect(p!.top + p!.h).toBeLessThan(200);
  });

  it('moves labels apart when their Stations are close', () => {
    const placed = placeLabels([box('a', 200, 200), box('b', 240, 205), box('c', 215, 240)]);
    for (const p of placed) for (const q of placed) if (p !== q) expect(overlap(p, q), `${p.id} and ${q.id}`).toBe(false);
  });
});

it('keeps Buffalo and Boston apart at the right screen edge', () => {
  const bounds = { left: 4, top: 4, right: 386, bottom: 840 };
  const labels = placeLabels([box('buffalo', 350, 240), box('boston', 380, 240)], bounds);
  for (const label of labels) expect(label.left + label.w).toBeLessThanOrEqual(bounds.right);
  expect(overlap(labels[0]!, labels[1]!)).toBe(false);
});
