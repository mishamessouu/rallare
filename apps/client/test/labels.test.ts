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

it('leaves the landmark in sight when the other side of the Station is free', () => {
  const [p] = placeLabels([box('seattle', 200, 200)], undefined, 7, [{ l: 170, t: 150, r: 230, b: 195 }]);
  expect(p?.side).toBe('below');
});

it('on a small screen shows no name far from its Station, and always the first ones', () => {
  const bounds = { left: 0, top: 0, right: 390, bottom: 500 };
  const crowd = Array.from({ length: 16 }, (_, i) => ({ ...box(`c${i}`, 180 + (i % 4) * 12, 200 + Math.floor(i / 4) * 12), first: i === 9 }));
  const placed = placeLabels([...crowd, box('under a panel', 200, 640)], bounds);
  expect(placed.find((p) => p.id === 'c9')?.hidden).toBe(false);
  expect(placed.find((p) => p.id === 'under a panel')?.hidden).toBe(true);
  const shown = placed.filter((p) => !p.hidden);
  expect(shown.length).toBeLessThan(crowd.length);
  for (const p of shown) {
    expect(Math.abs(p.top + p.h / 2 - p.y), p.id).toBeLessThan(60);
    for (const q of shown) if (p !== q) expect(overlap(p, q), `${p.id} and ${q.id}`).toBe(false);
  }
});
