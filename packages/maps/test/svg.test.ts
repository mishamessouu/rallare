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
});
