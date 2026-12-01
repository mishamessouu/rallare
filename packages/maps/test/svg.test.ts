import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { escapeXml } from '../src/index.js';

const script = fileURLToPath(new URL('../scripts/svg.ts', import.meta.url));

describe('the Map picture', () => {
  it('escapes the five XML special characters', () => {
    expect(escapeXml(`Rail & River <"x'>`)).toBe('Rail &amp; River &lt;&quot;x&apos;&gt;');
  });

  it('draws a Map whose names hold XML special characters as well-formed XML', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rallare-svg-'));
    const map = {
      id: 'amp', name: 'Rail & River',
      cities: [
        { id: 'a', name: 'Ann & Bo <1>', lon: 0, lat: 0 },
        { id: 'b', name: 'B', lon: 1, lat: 1 },
      ],
      routes: [{ id: 'r&1', a: 'a', b: 'b', length: 2, color: 'red' }],
      tickets: [],
    };
    writeFileSync(join(dir, 'map.json'), JSON.stringify(map));
    execFileSync(process.execPath, [script, join(dir, 'map.json'), join(dir, 'map.svg')], { stdio: 'pipe' });
    const svg = readFileSync(join(dir, 'map.svg'), 'utf8');
    expect(svg).toContain('Rail &amp; River');
    expect(svg).toContain('Ann &amp; Bo &lt;1&gt;');
    expect(svg).toContain('r&amp;1');
    // Every & starts an entity, and no < opens anything but a tag.
    expect(svg).not.toMatch(/&(?!amp;|lt;|gt;|quot;|apos;)/);
    expect(svg).not.toMatch(/<(?![a-z/!?])/);
  });

  /** Draw a Map with the script and return the SVG text. */
  function draw(map: unknown): string {
    const dir = mkdtempSync(join(tmpdir(), 'rallare-svg-'));
    writeFileSync(join(dir, 'map.json'), JSON.stringify(map));
    execFileSync(process.execPath, [script, join(dir, 'map.json'), join(dir, 'map.svg')], { stdio: 'pipe' });
    return readFileSync(join(dir, 'map.svg'), 'utf8');
  }

  /** The two ends of the painted Track of a Route, in drawing order. */
  function track(svg: string, id: string): number[] {
    const found = new RegExp(`<line x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)" stroke="[^"]+" stroke-width="5"[^>]*><title>${id} `).exec(svg);
    if (!found) throw new Error(`no Track for ${id}`);
    return found.slice(1).map(Number);
  }

  const twoCities = (b: { lon: number; lat: number }) => [
    { id: 'a', name: 'A', lon: 0, lat: 0 },
    { id: 'b', name: 'B', ...b },
  ];

  it('draws the two Tracks of a Double route apart when the Routes name their Cities in opposite order', () => {
    const svg = draw({
      id: 'pair', name: 'Pair', cities: twoCities({ lon: 2, lat: 1 }), tickets: [],
      routes: [
        { id: 'r1', a: 'a', b: 'b', length: 2, color: 'red', parallel: 'r2' },
        { id: 'r2', a: 'b', b: 'a', length: 2, color: 'blue', parallel: 'r1' },
      ],
    });
    const [ax1, ay1, ax2, ay2] = track(svg, 'r1');
    const [bx1, by1, bx2, by2] = track(svg, 'r2');
    const middle = (x1: number, y1: number, x2: number, y2: number) => ({ x: (x1 + x2) / 2, y: (y1 + y2) / 2 });
    const m1 = middle(ax1!, ay1!, ax2!, ay2!);
    const m2 = middle(bx1!, by1!, bx2!, by2!);
    // The Tracks run side by side, 9 px apart.
    expect(Math.hypot(m1.x - m2.x, m1.y - m2.y)).toBeCloseTo(9, 0);
  });

  it('gives a Map whose Cities share one longitude a finite picture with every City apart', () => {
    const svg = draw({
      id: 'ns', name: 'North to south', cities: [{ id: 'a', name: 'A', lon: 1, lat: 1 }, { id: 'b', name: 'B', lon: 1, lat: 2 }],
      routes: [{ id: 'r1', a: 'a', b: 'b', length: 1, color: 'red' }], tickets: [],
    });
    const [, , width, height] = /viewBox="([^"]+)"/.exec(svg)![1]!.split(' ').map(Number);
    expect(Number.isFinite(width) && Number.isFinite(height)).toBe(true);
    expect(svg).not.toMatch(/NaN|Infinity/);
    const dots = [...svg.matchAll(/<circle cx="([^"]+)" cy="([^"]+)"/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
    expect(dots).toHaveLength(2);
    for (const d of dots) expect(d.x >= 0 && d.x <= width! && d.y >= 0 && d.y <= height!).toBe(true);
    expect(Math.hypot(dots[0]!.x - dots[1]!.x, dots[0]!.y - dots[1]!.y)).toBeGreaterThan(50);
  });
});
