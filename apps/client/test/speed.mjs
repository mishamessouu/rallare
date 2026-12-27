// How heavy is the game on a computer without a graphics card? Builds the game, opens it at an old laptop's screen
// size with software drawing, and measures the processor time the whole browser uses.
//   taskset -c 0-3 node apps/client/test/speed.mjs [--shots=folder] [--board=photo|3d]
// "ms per frame" is processor time over all threads, so other work on this computer hardly changes it.
// "frames" is what you would see, and does depend on what else runs. GPU=1 uses the real graphics card.
// Without a card a browser shows the Photo board. --board=3d draws the 3D board on the processor instead.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

const board = process.argv.find((a) => a.startsWith('--board='))?.slice(8);
const shots = process.argv.find((a) => a.startsWith('--shots='))?.slice(8);
const root = fileURLToPath(new URL('../', import.meta.url));
const outDir = mkdtempSync(join(tmpdir(), 'rallare-speed-'));
await build({ root, logLevel: 'error', build: { outDir, emptyOutDir: true, rollupOptions: { input: [join(root, 'index.html'), join(root, 'sandbox.html')] } } });
const server = await preview({ root, logLevel: 'error', build: { outDir }, preview: { port: 0, host: '127.0.0.1' } });
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ args: process.env.GPU ? ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] : board === '3d' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--disable-gpu'] });

/** Processor time of this script's browser so far, in milliseconds. */
function cpu() {
  const rows = execFileSync('ps', ['-eo', 'pid=,ppid=']).toString().trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number));
  const family = new Set([process.pid]);
  for (let grew = true; grew;) { grew = false; for (const [pid, parent] of rows) if (family.has(parent) && !family.has(pid)) { family.add(pid); grew = true; } }
  family.delete(process.pid);
  let ticks = 0;
  for (const pid of family) try { const f = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' '); ticks += Number(f[11]) + Number(f[12]); } catch { /* it ended */ }
  return ticks * 10;
}

async function during(page, name, action) {
  await page.evaluate(() => { window.__frames = 0; });
  const [t, c] = [performance.now(), cpu()];
  await action();
  const frames = await page.evaluate(() => window.__frames);
  const seconds = (performance.now() - t) / 1000;
  const used = cpu() - c;
  console.log(`${name.padEnd(28)} ${(frames / seconds).toFixed(1).padStart(6)} frames/s  ${(used / Math.max(1, frames)).toFixed(0).padStart(6)} ms per frame  ${(used / seconds / 10).toFixed(0).padStart(5)} % of one core`);
}

async function open(path) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.on('pageerror', (e) => console.log(`page error: ${e.message}`));
  // Counts the frames the Board draws, not the frames of the page.
  await page.addInitScript(() => {
    window.__frames = 0;
    let drawn = false;
    // The 3D board draws with WebGL, the Photo board with Canvas 2D.
    for (const [pen, names] of [[WebGL2RenderingContext.prototype, ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']], [CanvasRenderingContext2D.prototype, ['drawImage', 'clearRect']]]) {
      for (const name of names) {
        const real = pen[name];
        pen[name] = function (...a) {
          if (!drawn) { drawn = true; queueMicrotask(() => { drawn = false; window.__frames++; }); }
          return real.apply(this, a);
        };
      }
    }
  });
  const [t, c] = [performance.now(), cpu()];
  await page.goto(base + path + (board ? `${path.includes('?') ? '&' : '?'}board=${board}` : ''));
  await page.waitForFunction(() => document.body.dataset.board === 'ready', null, { timeout: 120_000 });
  console.log(`${`open ${path.split('?')[0]}`.padEnd(28)} ${((performance.now() - t) / 1000).toFixed(1).padStart(6)} s until the Board stands, ${((cpu() - c) / 1000).toFixed(1)} s of processor time`);
  await page.waitForTimeout(3000);
  return page;
}

try {
  const home = await open('/');
  await during(home, 'front page', () => home.waitForTimeout(6000));
  if (shots) await home.screenshot({ path: join(shots, 'home.png') });
  await home.close();
  const table = await open('/sandbox.html?seed=7&turns=60&pace=0');
  if (shots) await table.screenshot({ path: join(shots, 'table.png') });
  await during(table, 'table, nothing happens', () => table.waitForTimeout(6000));
  await during(table, 'table, moving the Map', async () => {
    await table.mouse.move(700, 380); await table.mouse.wheel(0, -500); await table.mouse.down();
    for (let i = 0; i < 120; i++) { await table.mouse.move(700 + 200 * Math.sin(i / 9), 380 + 90 * Math.cos(i / 7)); await table.waitForTimeout(40); }
    await table.mouse.up();
  });
  if (shots) await table.screenshot({ path: join(shots, 'close.png') });
  console.log('one frame:', JSON.stringify(await table.evaluate(() => ({ board: window.__board.kind, calls: window.__board.calls(), triangles: window.__board.triangles?.() }))));
} finally {
  await browser.close();
  await server.close();
  rmSync(outDir, { recursive: true, force: true });
}
