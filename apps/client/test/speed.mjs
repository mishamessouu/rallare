// How does the game feel on an old laptop? Builds the game and plays with a mouse that moves 125 times a second.
//   node apps/client/test/speed.mjs [--slow=4] [--cores=1] [--board=photo|3d] [--dpr=1] [--size=1366x768] [--shots=folder] [--built=folder] [--only=drag,zoom]
// --slow=4: the whole browser gets a quarter of the time of each core (Linux with systemd). 4 is like a cheap laptop
// from about 2012, 8 is worse than anything people still use. GPU=1 uses the real graphics card, without it there is none.
// Read "middle", "worst 5%" and "longest": the time between two frames. 17 ms is perfect, over 50 ms is felt.
// "answer" is the time from a click to the first new picture.
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

const flag = (name, other) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? other;
const slow = Number(flag('slow', 1));
const cores = Number(flag('cores', slow > 1 ? 1 : 4));
const board = flag('board');
const shots = flag('shots');
const only = flag('only')?.split(',');
const [width, height] = flag('size', '1366x768').split('x').map(Number);

const root = fileURLToPath(new URL('../', import.meta.url));
const temp = mkdtempSync(join(tmpdir(), 'rallare-speed-'));
const outDir = flag('built') ?? join(temp, 'dist');
if (!existsSync(join(outDir, 'sandbox.html'))) await build({ root, logLevel: 'error', build: { outDir, emptyOutDir: true, rollupOptions: { input: [join(root, 'index.html'), join(root, 'sandbox.html')] } } });
if (process.argv.includes('--build-only')) process.exit(0);

// Only the browser is slow, not this script: a small starter puts it in its own corner.
let executablePath;
if (slow > 1 || cores < 4) {
  executablePath = join(temp, 'slow-browser.sh');
  const first = Number(flag('core', 2));
  const quota = slow > 1 ? `systemd-run --user --scope -q -p CPUQuota=${Math.round((100 * cores) / slow)}% -p CPUQuotaPeriodSec=5ms ` : '';
  writeFileSync(executablePath, `#!/bin/sh\nexec ${quota}taskset -c ${first}-${first + cores - 1} "${chromium.executablePath().replace(/chromium-(\d+).*/, (_, v) => `chromium_headless_shell-${v}`)}"/*/chrome-headless-shell "$@"\n`);
  chmodSync(executablePath, 0o755);
}
const server = await preview({ root, logLevel: 'error', build: { outDir }, preview: { port: 0, host: '127.0.0.1' } });
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), args: process.env.GPU ? ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] : board === '3d' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--disable-gpu'] });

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

async function open(path) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Number(flag('dpr', 1)) });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log(`page error: ${e.message}`));
  const t = performance.now();
  await page.goto(`${base}${path}${path.includes('?') ? '&' : '?'}${board ? `board=${board}` : ''}`);
  await page.waitForFunction(() => document.body.dataset.board === 'ready', null, { timeout: 60_000 });
  console.log(`${`open ${path.split('?')[0]}`.padEnd(20)} ${((performance.now() - t) / 1000).toFixed(1)} s until the Board stands`);
  await page.waitForTimeout(2500);
  return { page, cdp: await context.newCDPSession(page) };
}

/** Does `act` 125 times a second for a while, and prints the time between two frames. */
async function run({ page }, name, act, ms = 3500) {
  if (only && !only.some((o) => name.startsWith(o))) return;
  await page.evaluate(() => {
    const g = window.__speed = { times: [], on: true, answers: [] };
    const frame = (t) => { g.times.push(t); if (g.on) requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
    g.watch = new PerformanceObserver((list) => { for (const e of list.getEntries()) if (/^(pointerup|click|keydown)$/.test(e.name)) g.answers.push(e.duration); });
    g.watch.observe({ type: 'event', durationThreshold: 16 });
  });
  const [t, c] = [performance.now(), cpu()];
  const sent = [];
  for (let i = 0; performance.now() - t < ms; i++) { const p = act(i); if (p) sent.push(p.catch(() => {})); await new Promise((r) => setTimeout(r, 8)); }
  await Promise.all(sent);
  const wall = performance.now() - t;
  const used = cpu() - c;
  const { times, answers } = await page.evaluate(() => { const g = window.__speed; g.on = false; g.watch.disconnect(); return { times: g.times, answers: g.answers }; });
  const gaps = times.slice(1).map((v, i) => v - times[i]).sort((a, b) => a - b);
  const at = (share) => `${gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * share))].toFixed(0)}`.padStart(4);
  console.log(`${name.padEnd(20)} ${((gaps.length / wall) * 1000).toFixed(0).padStart(3)} fps   middle ${at(0.5)}   worst 5% ${at(0.95)}   longest ${at(1)} ms   ${(used / gaps.length).toFixed(1).padStart(6)} ms of processor a frame${answers.length ? `   answer ${Math.max(...answers).toFixed(0)} ms at most` : ''}`);
}

try {
  console.log(`${width}x${height}, ${cores} core(s) at 1/${slow} speed, ${process.env.GPU ? 'graphics card' : 'no graphics card'}`);
  if (!only || only.includes('front')) {
    const home = await open('/');
    await run(home, 'front page', () => null);
    if (shots) await home.page.screenshot({ path: join(shots, 'home.png') });
    await home.page.close();
  }
  const table = await open('/sandbox.html?seed=7&turns=60&pace=0');
  const { page, cdp } = table;
  if (shots) await page.screenshot({ path: join(shots, 'table.png') });
  const mouse = (type, x, y, more = {}) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: 1, ...more });
  const bare = { button: 'none', buttons: 0 };
  const [cx, cy] = [width * 0.5, height * 0.45];
  await run(table, 'rest', () => null, 2000);
  await run(table, 'hover Routes', (i) => mouse('mouseMoved', cx + width * 0.3 * Math.sin(i / 60), cy + height * 0.2 * Math.cos(i / 43), bare));
  await run(table, 'hover cards', (i) => mouse('mouseMoved', cx + width * 0.15 * Math.sin(i / 40), height * 0.94, bare));
  await run(table, 'zoom', (i) => (i % 12 ? null : cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cx, y: cy, deltaX: 0, deltaY: Math.floor(i / 120) % 2 ? 100 : -100 })));
  await page.keyboard.press('1');
  await page.waitForTimeout(800);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cx, y: cy, deltaX: 0, deltaY: -400 });
  await page.waitForTimeout(1200);
  await mouse('mousePressed', cx, cy);
  await run(table, 'drag', (i) => mouse('mouseMoved', cx + width * 0.16 * Math.sin(i / 25), cy + height * 0.14 * Math.cos(i / 19)));
  await mouse('mouseReleased', cx, cy);
  if (shots) { await page.waitForTimeout(1500); await page.screenshot({ path: join(shots, 'close.png') }); }
  await run(table, 'views', (i) => (i % 90 ? null : page.keyboard.press(String(2 + ((i / 90) % 3)))));
  await page.keyboard.press('1');
  await page.waitForTimeout(1500);
  // A Claim from click to train: the longest Route in the list, then the button.
  await run(table, 'claim', (i) => (i === 20 ? page.locator('[data-action="claimable-list"]').click() : i === 90 ? page.locator('.claimable-pop [data-route]').first().click() : i === 200 ? page.locator('[data-action="claim"]').click() : null), 5000);
} finally {
  await browser.close();
  await server.close();
  rmSync(temp, { recursive: true, force: true });
}
