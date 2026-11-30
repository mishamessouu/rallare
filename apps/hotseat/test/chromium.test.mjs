// Where the browser tests find Chromium (issue #50). Plain JavaScript: these
// tests need Node, and the hot-seat tsconfig has DOM types only.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Where playwright-core looks for Chromium, from a fresh Node process with this environment. */
function chromiumPath(env) {
  const module = new URL('./chromium.mjs', import.meta.url).href;
  const code = `const { chromium } = await import(${JSON.stringify(module)}); console.log(chromium.executablePath());`;
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'PLAYWRIGHT_BROWSERS_PATH' && k !== 'XDG_CACHE_HOME'));
  return execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...clean, ...env }, encoding: 'utf8' }).trim();
}

describe('the browser for the browser tests', () => {
  it("looks in the platform's default cache when nobody sets PLAYWRIGHT_BROWSERS_PATH", () => {
    const home = mkdtempSync(join(tmpdir(), 'rallare-home-'));
    // Linux keeps the cache under XDG_CACHE_HOME, macOS under ~/Library/Caches, Windows under LOCALAPPDATA.
    const path = chromiumPath({ HOME: home, XDG_CACHE_HOME: join(home, '.cache'), LOCALAPPDATA: join(home, 'AppData') });
    expect(path.startsWith(home)).toBe(true);
    expect(path).toContain('ms-playwright');
  });

  it('uses PLAYWRIGHT_BROWSERS_PATH when it is set', () => {
    const shared = mkdtempSync(join(tmpdir(), 'rallare-browsers-'));
    expect(chromiumPath({ PLAYWRIGHT_BROWSERS_PATH: shared }).startsWith(shared)).toBe(true);
  });
});
