// Plays a full online Game on the 3D Board, end to end, in headless Chromium.
// It builds the 3D Board and the online server, starts the server with a
// fresh DATA_DIR, creates a 3-Player Game on the Host page, opens the Host
// page's Seat link for each Player, and plays to the end screen by clicking
// the UI: Market and Deck buttons, Destination ticket choices, and Claims by
// clicking the Track on the 3D canvas, then the claim panel.
//
// The test finds where a Track is on screen through window.__board.where(),
// a read-only handle of the Board. The click itself is a real mouse click on
// the canvas, picked by the Board's own code.
//
// Run from the repo root: npm run test:online -w apps/client
// Env: PORT (default 8142), SKIP_BUILD=1 to use the last build, MAX_TURNS.
// Screenshots go to apps/client/test/shots/ (not committed).
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.PLAYWRIGHT_BROWSERS_PATH ??= '/data/cache/xdg/ms-playwright';
const { chromium } = await import('playwright-core');

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const shots = fileURLToPath(new URL('shots/', import.meta.url));
mkdirSync(shots, { recursive: true });
const PORT = Number(process.env.PORT ?? 8142);
const MAX_TURNS = Number(process.env.MAX_TURNS ?? 400);
const ACTIVE = ['turn', 'second', 'claim', 'tickets'];
const VIEWPORT = { width: 1440, height: 900 };

if (!process.env.SKIP_BUILD) {
  for (const args of [['run', 'build', '-w', 'apps/client'], ['run', 'build:online', '-w', 'apps/hotseat']]) {
    const build = spawnSync('npm', args, { cwd: repo, stdio: 'inherit' });
    if (build.status !== 0) process.exit(1);
  }
}

const dataDir = mkdtempSync(join(tmpdir(), 'rallare-3d-test-'));
const base = `http://127.0.0.1:${PORT}/`;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
let server = null;
let serverLog = '';

async function startServer() {
  server = spawn(process.execPath, ['apps/hotseat/dist/server/server.js'], { cwd: repo, env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir } });
  server.stdout.on('data', (d) => { serverLog += d; });
  server.stderr.on('data', (d) => { serverLog += d; });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${base}healthz`)).ok) return; } catch { /* not up yet */ }
    await sleep(100);
  }
  throw new Error(`the server did not start on port ${PORT}`);
}
async function stopServer() {
  if (!server) return;
  const s = server;
  server = null;
  const exited = new Promise((done) => s.once('exit', done));
  s.kill('SIGTERM');
  await exited;
}

const checks = [];
function check(ok, what) {
  checks.push(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) console.error(`FAIL ${what}`);
}
const notes = [];

// Software WebGL, as on a machine without a GPU.
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const seats = []; // { name, url, context, page }

function watch(page, who) {
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${who} console ${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`${who} page error: ${e.message}`));
}

async function openSeat(seat, suffix = '') {
  seat.context ??= await browser.newContext({ viewport: VIEWPORT });
  const page = await seat.context.newPage();
  watch(page, seat.name);
  await page.goto(seat.url + suffix);
  await page.waitForSelector('.table[data-mode]', { timeout: 20000 });
  await page.waitForFunction(() => Boolean(window.__board));
  return page;
}

const mode = (page) => page.evaluate(() => (document.body.dataset.screen === 'end' ? 'end' : document.querySelector('.table')?.getAttribute('data-mode') ?? document.body.dataset.screen));
const version = (page) => page.evaluate(() => Number(document.body.dataset.version ?? 0));
const shot = (page, name) => page.screenshot({ path: `${shots}${name}.png` });
const errorText = (page) => page.locator('[data-error]').textContent({ timeout: 1000 }).catch(() => null);

/** Run one click and wait for the server's answer: the next state, or a Rule error. */
async function acted(page, click) {
  const before = await version(page);
  await click();
  await page.waitForFunction((v) => Number(document.body.dataset.version ?? 0) > v, before, { timeout: 8000 });
}

/** The Seat whose Player must act now, once every page has caught up; null once all pages show the end. */
async function active() {
  for (let i = 0; i < 200; i++) {
    const modes = await Promise.all(seats.map((s) => mode(s.page)));
    if (modes.every((m) => m === 'end')) return null;
    const at = modes.findIndex((m) => ACTIVE.includes(m));
    if (at >= 0) return seats[at];
    await sleep(50);
  }
  throw new Error('no page became active');
}

/** Hover and click a Track on the 3D canvas. False when the Track is not on screen or a panel covers it. */
async function clickRoute(page, route, { hoverShot } = {}) {
  const at = await page.evaluate((r) => window.__board.where(r), route);
  if (!at) return false;
  const onCanvas = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName === 'CANVAS', at);
  if (!onCanvas) return false;
  await page.mouse.move(at.x, at.y);
  await page.waitForSelector('[data-tooltip]:not([hidden])', { timeout: 2000 });
  if (hoverShot) await shot(page, hoverShot);
  await page.mouse.click(at.x, at.y);
  return true;
}

/** City labels: none overlaps another, and none sits under a panel or off screen. */
async function labelProblems(page) {
  return page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.labels span')].map((el) => ({ id: el.dataset.city, r: el.getBoundingClientRect() }));
    const panels = [...document.querySelectorAll('[data-panel]')].map((el) => el.getBoundingClientRect());
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const out = [];
    for (let i = 0; i < boxes.length; i++) {
      const a = boxes[i];
      if (a.r.left < 0 || a.r.top < 0 || a.r.right > innerWidth || a.r.bottom > innerHeight) out.push(`${a.id} off screen`);
      for (const p of panels) if (hit(a.r, p)) out.push(`${a.id} under a panel`);
      for (let j = i + 1; j < boxes.length; j++) if (hit(a.r, boxes[j].r)) out.push(`${a.id} overlaps ${boxes[j].id}`);
    }
    return { count: boxes.length, minFont: Math.min(...[...document.querySelectorAll('.labels span')].map((el) => parseFloat(getComputedStyle(el).fontSize))), out };
  });
}

try {
  await startServer();
  // The Host page: three Players, a fixed Seed. Its Seat links open the 3D Board.
  const hostContext = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  const host = await hostContext.newPage();
  watch(host, 'host');
  await host.goto(base);
  for (const [i, name] of ['Anna', 'Bea', 'Cem'].entries()) await host.fill(`[data-seat-name="${i}"]`, name);
  await host.fill('[data-seed]', '2026');
  await host.click('[data-action="create"]');
  await host.waitForSelector('.link-row [data-link2d]');
  const links = await host.$$eval('.link-row', (rows) => rows.map((r) => ({
    name: r.querySelector('strong').textContent, url: r.querySelector('input').value, flat: r.querySelector('[data-link2d]')?.href,
  })));
  check(links.length === 3 && links.every((l) => /\/board\?seat=[0-9a-f]{32}$/.test(l.url)), 'the Host page gives each Player a 3D Board link');
  check(links.every((l) => l.flat === l.url.replace('/board?', '/play?')), 'each row also links the same Seat on the 2D board');
  await shot(host, '01-host-links');

  // The 2D board still opens from its link.
  {
    const flat = await hostContext.newPage();
    watch(flat, 'flat');
    await flat.goto(links[0].flat);
    await flat.waitForSelector('.table[data-mode]');
    check(true, 'the 2D board link opens the 2D table');
    await flat.close();
  }

  for (const l of links) seats.push({ name: l.name, url: l.url });
  for (const s of seats) s.page = await openSeat(s);

  // A wrong Seat token shows no table.
  {
    const stranger = await (await browser.newContext()).newPage();
    await stranger.goto(`${base}board?seat=0000`);
    await sleep(800);
    check(await stranger.locator('.table').count() === 0, 'a wrong Seat token shows no table');
    await stranger.context().close();
  }

  // Starting tickets: every Player chooses at once, on their own screen.
  const modes = await Promise.all(seats.map((s) => mode(s.page)));
  check(modes.every((m) => m === 'tickets'), `all 3 Players choose starting tickets at once (${modes})`);
  {
    const page = seats[0].page;
    check(/Your choice/.test(await page.textContent('[data-status]')), 'the header says "Your choice" while choosing tickets');
    const first = page.locator('.choose [data-ticket]').first();
    const id = await first.getAttribute('data-ticket');
    await first.hover();
    const lit = await page.locator('.labels span.hl').count();
    check(lit === 2, `pointing at ticket ${id} marks its 2 Cities on the Map (${lit})`);
    await shot(page, '02-starting-tickets');
    const boxes = page.locator('[data-keep]');
    await boxes.nth(1).uncheck();
    await boxes.nth(2).uncheck();
    await acted(page, () => page.click('[data-action="keep"]'));
    const error = await errorText(page);
    check(/Keep more Destination tickets/.test(error ?? ''), `too few tickets shows the server's Rule error: "${error}"`);
    await boxes.nth(1).check();
  }
  for (const s of seats) {
    if (s !== seats[0]) await s.page.locator('[data-keep]').nth(2).uncheck();
    await acted(s.page, () => s.page.click('[data-action="keep"]'));
  }
  await sleep(300);
  {
    const page = seats[0].page;
    const labels = await labelProblems(page);
    check(labels.count === 33 && labels.out.length === 0, `all ${labels.count} City labels are on screen, clear of panels, and do not overlap (${labels.out.join('; ') || 'none'})`);
    check(labels.minFont >= 12, `City labels are ${labels.minFont}px or larger`);
    const marked = await page.locator('.labels span.ticket').count();
    check(marked >= 2, `the Cities of the kept Destination tickets are marked on the Map (${marked})`);
    await shot(page, '03-board-start');
    // The Ticket path: pointing at a kept ticket lights its way along the Tracks and says what it needs.
    const ticket = page.locator('.tickets li[data-ticket]').first();
    await ticket.hover();
    const line = await page.locator('.tickets [data-path]').textContent({ timeout: 3000 }).catch(() => null);
    check(/Needs \d+ more Routes?: \d+ Train pieces?/.test(line ?? ''), `pointing at a ticket shows its Ticket path: "${line}"`);
    await shot(page, '03b-ticket-path');
    await ticket.click();
    await page.mouse.move(600, 880);
    check(await page.locator('.tickets [data-path]').count() === 1, 'a clicked ticket keeps its Ticket path lit');
    await ticket.click();
    await page.mouse.move(600, 880);
    check(await page.locator('.tickets [data-path]').count() === 0, 'a second click puts the Ticket path away');
  }

  let turns = 0;
  const did = { market: 0, deck: 0, claim: 0, tickets: 0, error: 0, second: 0, titles: 0, clickMiss: 0, skipped: 0, waitingClick: 0 };
  for (;;) {
    const seat = await active();
    if (!seat || turns >= MAX_TURNS) break;
    const page = seat.page;
    const m = await mode(page);
    if (m === 'tickets') {
      await acted(page, () => page.click('[data-action="keep"]'));
      continue;
    }
    const title = await page.title();
    const status = await page.textContent('[data-status]');
    const others = seats.filter((s) => s !== seat);
    if (/Your Turn/.test(title) && /Your Turn/.test(status ?? '') && new RegExp(`Waiting for ${seat.name}`).test(await others[0].page.title())) did.titles++;

    if (turns === 4) {
      // A waiting Player who clicks a Track sees that it is not their Turn.
      const other = others[0].page;
      if (await clickRoute(other, 'r40')) {
        const error = await errorText(other);
        check(/not your Turn/.test(error ?? ''), `a waiting Player clicking a Track sees: "${error}"`);
        did.waitingClick++;
        await shot(other, '07-waiting');
      }
    }

    const lit = await page.evaluate(() => window.__board.lit());
    const claimed = new Set(await page.evaluate(() => window.__board.claimed()));
    if (turns === 2 || (turns > 10 && turns % 15 === 0 && await page.locator('[data-action="draw-tickets"]:not(.not-allowed):not(:disabled)').count())) {
      await acted(page, () => page.click('[data-action="draw-tickets"]'));
      if (await mode(page) === 'tickets') {
        const boxes = page.locator('[data-keep]');
        const n = await boxes.count();
        for (let i = 1; i < n; i++) await boxes.nth(i).uncheck();
        if (did.tickets === 0) await shot(page, '05-draw-tickets');
        await acted(page, () => page.click('[data-action="keep"]'));
        did.tickets++;
      }
    } else if (lit.length > 0 && turns >= 3) {
      if (did.error === 0) {
        // An unlit, unclaimed Track: the message is the server's reason.
        const all = Array.from({ length: 74 }, (_, i) => `r${i + 1}`);
        const target = all.find((r) => !lit.includes(r) && !claimed.has(r));
        if (target && await clickRoute(page, target)) {
          const error = await errorText(page);
          check(Boolean(error), `clicking a Track that is not lit shows why: "${error}"`);
          did.error++;
        }
      }
      let opened = false;
      for (const route of lit) {
        if (!await clickRoute(page, route, did.claim === 0 ? { hoverShot: '04-hover' } : {})) { did.clickMiss++; continue; }
        if (await mode(page) === 'claim') { opened = true; break; }
        did.clickMiss++;
      }
      check(opened, 'clicking a lit Track on the 3D Board opens the claim panel');
      if (did.claim === 0) await shot(page, '06-claim-panel');
      // Another Player sees the Wagons drop, and the Escape key skips the animation (as a click on the board does).
      // Measured inside that page, the moment the new Claim arrives, so slow software WebGL cannot hide it.
      const other = others[0].page;
      const watching = did.skipped === 0 ? other.evaluate(() => new Promise((done) => {
        const before = window.__board.claimed().length;
        const tick = () => {
          if (window.__board.claimed().length <= before) return setTimeout(tick, 5);
          setTimeout(() => {
            const running = window.__board.animating();
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
            done({ running, after: window.__board.animating() });
          }, 30);
        };
        tick();
      })) : null;
      await acted(page, () => page.click('[data-action="claim"]'));
      did.claim++;
      if (watching) {
        const { running, after } = await watching;
        check(running > 0 && after === 0, `the Claim animation runs on the other screens (${running}) and Escape skips it (${after} left)`);
        did.skipped++;
      }
    } else {
      const firstFromMarket = turns % 2 === 0;
      const market = page.locator('[data-market]:not(.not-allowed):not(.wild)');
      if (firstFromMarket && await market.count()) { await acted(page, () => market.first().click()); did.market++; }
      else { await acted(page, () => page.click('[data-action="deck"]')); did.deck++; }
      if (await mode(page) === 'second') {
        did.second++;
        if (did.second === 1) await shot(page, '08-second-draw');
        if (await page.locator('[data-market].wild').count() && did.error < 2) {
          await acted(page, () => page.locator('[data-market].wild').first().click());
          const error = await errorText(page);
          check(/Wild card from the Market cannot/.test(error ?? ''), `a Wild second card shows the server's Rule error: "${error}"`);
          did.error++;
        }
        const second = page.locator('[data-market]:not(.not-allowed):not(.wild)');
        if (!firstFromMarket && await second.count()) { await acted(page, () => second.first().click()); did.market++; }
        else { await acted(page, () => page.click('[data-action="deck"]')); did.deck++; }
      }
    }
    turns++;
    if (turns === 45) await shot(page, '09-mid-game');
    if (turns === 90) await shot(page, '10-late-game');
  }

  check(turns >= 10, `played ${turns} Turns (10 or more)`);
  for (const k of ['market', 'deck', 'claim', 'tickets', 'second', 'waitingClick']) check(did[k] > 0, `${k}: ${did[k]}`);
  check(did.titles > turns / 2, `the active page said "Your Turn" and another said "Waiting for" on ${did.titles} of ${turns} Turns`);
  notes.push(`Claims by clicking the 3D Track: ${did.claim}; clicks that missed and tried the next lit Track: ${did.clickMiss}`);
  const ends = await Promise.all(seats.map((s) => s.page.evaluate(() => document.body.dataset.screen)));
  check(ends.every((e) => e === 'end'), `every Player reached the end screen after ${turns} Turns (${ends})`);
  for (const s of seats) {
    const rows = await s.page.locator('.scores tbody tr').count();
    check(rows === 3, `${s.name}'s end screen ranks ${rows} Players`);
  }
  console.log(await seats[0].page.textContent('.end h1'));
  for (const s of seats) await shot(s.page, `11-end-${s.name}`);
  await seats[0].page.click('text=Show the board');
  await sleep(300);
  await shot(seats[0].page, '12-end-board');

  // Headless frame rate and draw calls, with the frame loop always on (?stats).
  for (const s of seats) await s.page.close();
  const statsPage = await openSeat(seats[0], '&stats=1');
  await statsPage.click('text=Show the board');
  await sleep(5000);
  const stats = await statsPage.textContent('[data-stats]');
  const calls = await statsPage.evaluate(() => window.__board.calls());
  notes.push(`Headless (SwiftShader software WebGL, ${VIEWPORT.width}x${VIEWPORT.height}, the board at the end of the Game): ${stats}, draw calls ${calls}`);
  await shot(statsPage, '13-stats');
} catch (e) {
  check(false, `the run threw: ${e.stack}`);
  for (const s of seats) if (s.page && !s.page.isClosed()) await shot(s.page, `error-${s.name}`).catch(() => {});
} finally {
  await browser.close();
  await stopServer();
  rmSync(dataDir, { recursive: true, force: true });
}
for (const p of problems) check(false, p);
check(problems.length === 0, 'no console errors or warnings');
const counts = new Map();
for (const c of checks) counts.set(c, (counts.get(c) ?? 0) + 1);
console.log([...counts].map(([c, n]) => (n > 1 ? `${c} (x${n})` : c)).join('\n'));
for (const n of notes) console.log(`NOTE ${n}`);
if (checks.some((c) => c.startsWith('FAIL'))) console.log(`Server log:\n${serverLog}`);
console.log(`Screenshots: ${shots}`);
process.exit(checks.some((c) => c.startsWith('FAIL')) ? 1 : 0);
