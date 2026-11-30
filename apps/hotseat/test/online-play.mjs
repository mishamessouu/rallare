// STOP-GAP (issue #42): plays the online mode end to end. It builds the pages
// and the server, starts the server on a free port with a fresh DATA_DIR,
// creates a 3-Player Game on the Host page, opens one browser context per Seat
// link, and plays to the end screen. Mid-game it closes and reopens one
// Player's page, and it restarts the server. Screenshots go to test/shots/.
// Run from the repo root: npm run test:online -w apps/hotseat
// Set SKIP_BUILD=1 to use the last build. Needs the Chromium that matches
// playwright-core (see play.mjs).
//
// Three servers:
// - default: the Node stop-gap server (dist/server/server.js).
// - SERVER=wrangler: the Cloudflare Worker under `wrangler dev`, on a free
//   port with fresh local Durable Object storage. The restart check stops and
//   starts `wrangler dev`, so each Game comes back from SQLite storage.
//   npm run test:online:cf -w apps/hotseat
// - BASE_URL=http://127.0.0.1:8787/: a server that already runs. The test
//   cannot restart it, so it skips the restart check and says so.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.PLAYWRIGHT_BROWSERS_PATH ??= '/data/cache/xdg/ms-playwright';
const { chromium } = await import('playwright-core');

const root = fileURLToPath(new URL('..', import.meta.url));
const shots = fileURLToPath(new URL('shots/', import.meta.url));
mkdirSync(shots, { recursive: true });
const MAX_TURNS = Number(process.env.MAX_TURNS ?? 400);
const REOPEN_AT = 20;
const RESTART_AT = 35;
const ACTIVE = ['turn', 'second', 'claim', 'tickets'];

const BASE_URL = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/?$/, '/') : null;
const WRANGLER = !BASE_URL && process.env.SERVER === 'wrangler';
const CAN_RESTART = !BASE_URL;

if (!process.env.SKIP_BUILD && !BASE_URL) {
  const build = spawnSync('npm', ['run', WRANGLER ? 'build:cf' : 'build:online'], { cwd: root, stdio: 'inherit' });
  if (build.status !== 0) process.exit(1);
}

const freePort = () => new Promise((done) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => done(p)); });
});
const port = BASE_URL ? null : await freePort();
const inspectorPort = WRANGLER ? await freePort() : null;
const dataDir = mkdtempSync(join(tmpdir(), 'rallare-online-test-'));
const base = BASE_URL ?? `http://127.0.0.1:${port}/`;
let server = null;
let serverLog = '';

async function startServer() {
  if (BASE_URL) {
    if (!(await fetch(`${base}healthz`).catch(() => null))?.ok) throw new Error(`nothing answers at ${base}healthz`);
    return;
  }
  server = WRANGLER
    // detached: wrangler starts workerd as a child, and the whole process group must stop on a restart.
    ? spawn(join(root, '../../node_modules/.bin/wrangler'), ['dev', '-c', 'worker/wrangler.jsonc', '--ip', '127.0.0.1', '--port', String(port),
      '--inspector-port', String(inspectorPort), '--persist-to', dataDir, '--show-interactive-dev-session=false'], { cwd: root, detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } })
    : spawn(process.execPath, ['dist/server/server.js'], { cwd: root, env: { ...process.env, PORT: String(port), DATA_DIR: dataDir } });
  server.stdout.on('data', (d) => { serverLog += d; });
  server.stderr.on('data', (d) => { serverLog += d; });
  for (let i = 0; i < (WRANGLER ? 600 : 100); i++) {
    try { if ((await fetch(`${base}healthz`)).ok) return; } catch { /* not up yet */ }
    await sleep(100);
  }
  throw new Error('the server did not start');
}
async function stopServer() {
  if (!server) return;
  const s = server;
  server = null;
  const exited = new Promise((done) => s.once('exit', done));
  if (WRANGLER) { try { process.kill(-s.pid, 'SIGTERM'); } catch { /* gone */ } } else s.kill('SIGTERM');
  await exited;
}
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const checks = [];
function check(ok, what) {
  checks.push(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) console.error(`FAIL ${what}`);
}

const browser = await chromium.launch();
const problems = [];
/** Console errors while the server is down on purpose: the browser logs each failed WebSocket try. */
const expected = [];
let restarting = false;
const seats = []; // { name, url, context, page }

async function openSeat(seat) {
  seat.context ??= await browser.newContext({ viewport: { width: 1500, height: 900 } });
  const page = await seat.context.newPage();
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    const line = `${seat.name} console ${m.type()}: ${m.text()}`;
    (restarting && /WebSocket/.test(m.text()) ? expected : problems).push(line);
  });
  page.on('pageerror', (e) => problems.push(`${seat.name} page error: ${e.message}`));
  await page.goto(seat.url);
  await page.waitForSelector('.table[data-mode]');
  seat.page = page;
}

const mode = (page) => page.evaluate(() => document.querySelector('.table')?.getAttribute('data-mode') ?? document.body.dataset.screen);
const version = (page) => page.evaluate(() => Number(document.body.dataset.version ?? 0));
const shot = (page, name) => page.screenshot({ path: `${shots}online-${name}.png` });

/** Run one click on a page and wait for the server's answer: the next state, or a Rule error. */
async function acted(page, click) {
  const before = await version(page);
  await click();
  await page.waitForFunction((v) => Number(document.body.dataset.version ?? 0) > v, before, { timeout: 5000 });
}

/** The Seat whose Player must act now, once every page has caught up; null once all pages show the end. */
async function active() {
  for (let i = 0; i < 100; i++) {
    const modes = await Promise.all(seats.map((s) => mode(s.page)));
    if (modes.every((m) => m === 'end')) return null;
    const at = modes.findIndex((m) => ACTIVE.includes(m));
    if (at >= 0) return seats[at];
    await sleep(50);
  }
  throw new Error('no page became active');
}

try {
  await startServer();
  // The Host page: three Players. The server chooses the Seed (#57).
  const hostContext = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  const host = await hostContext.newPage();
  host.on('console', (m) => { if (m.type() === 'error') problems.push(`host console: ${m.text()}`); });
  await host.goto(base);
  for (const [i, name] of ['Anna', 'Bea', 'Cem'].entries()) await host.fill(`[data-seat-name="${i}"]`, name);
  check(await host.locator('[data-seed]').count() === 0, 'the Host page has no Seed field');
  await host.click('[data-action="create"]');
  await host.waitForSelector('.link-row');
  const links = await host.$$eval('.link-row', (rows) => rows.map((r) => ({ name: r.querySelector('strong').textContent, url: r.querySelector('input').value })));
  check(links.length === 3, `the Host page lists ${links.length} Seat links`);
  // Node: a bare token. Cloudflare: `<Game id>-<token>`, so the Worker finds the Game's Durable Object.
  const SEAT_LINK = /play\?seat=(?:[0-9a-f]{16}-)?[0-9a-f]{32}$/;
  check(new Set(links.map((l) => l.url)).size === 3 && links.every((l) => SEAT_LINK.test(l.url)), `each Seat link has its own secret token (${links[0]?.url})`);
  await shot(host, '01-host-links');

  for (const l of links) seats.push({ name: l.name, url: l.url });
  for (const s of seats) await openSeat(s);
  const hostUrl = host.url();
  await host.reload();
  await host.waitForFunction(() => document.querySelectorAll('.link-row .online.on').length === 3);
  check(true, `the Host page shows all 3 Seats connected after a reload (${hostUrl.includes('?host=')})`);

  // A page with no or a wrong Seat token gets nothing private.
  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto(`${base}play?seat=0000`);
  await sleep(800);
  check(await stranger.locator('.table').count() === 0, 'a wrong Seat token shows no table');
  await stranger.context().close();

  // Starting tickets: every Player chooses at the same time, on their own screen.
  const modes = await Promise.all(seats.map((s) => mode(s.page)));
  check(modes.every((m) => m === 'tickets'), `all 3 Players choose starting tickets at once (${modes})`);
  check(await seats[0].page.locator('.cover').count() === 0, 'no cover screen online');
  {
    const page = seats[0].page;
    const boxes = page.locator('[data-keep]');
    await boxes.nth(1).uncheck();
    await boxes.nth(2).uncheck();
    await acted(page, () => page.click('[data-action="keep"]'));
    const error = await page.textContent('[data-error]');
    check(/Keep more Destination tickets/.test(error ?? ''), `too few tickets shows the server's Rule error: "${error}"`);
    await boxes.nth(1).check();
    await shot(page, '02-starting-tickets');
  }
  for (const s of seats) {
    if (s !== seats[0]) await s.page.locator('[data-keep]').nth(2).uncheck();
    await acted(s.page, () => s.page.click('[data-action="keep"]'));
  }

  let turns = 0;
  const did = { market: 0, deck: 0, claim: 0, tickets: 0, error: 0, second: 0, reopen: 0, restart: 0, titles: 0 };
  for (;;) {
    const seat = await active();
    if (!seat || turns >= MAX_TURNS) break;
    const page = seat.page;
    const m = await mode(page);
    if (m === 'tickets') {
      await acted(page, () => page.click('[data-action="keep"]'));
      continue;
    }
    // The tab title and the header say whose Turn it is.
    const title = await page.title();
    const status = await page.textContent('[data-status]');
    const others = seats.filter((s) => s !== seat);
    const otherTitle = await others[0].page.title();
    if (/Your Turn/.test(title) && /Your Turn/.test(status ?? '') && new RegExp(`Waiting for ${seat.name}`).test(otherTitle)) did.titles++;
    if (turns === 4) {
      // A Route click on a waiting page says it is not their Turn.
      await others[0].page.locator('.hit').first().click({ force: true });
      const error = await others[0].page.textContent('[data-error]');
      check(/not your Turn/.test(error ?? ''), `a waiting Player clicking a Route sees: "${error}"`);
      await shot(others[0].page, '03-waiting');
    }

    const lit = await page.locator('.hit.lit').count();
    if (turns === 2 || (turns > 10 && turns % 15 === 0 && await page.locator('[data-action="draw-tickets"]:not(.not-allowed)').count())) {
      await acted(page, () => page.click('[data-action="draw-tickets"]'));
      if (await mode(page) === 'tickets') {
        const boxes = page.locator('[data-keep]');
        const n = await boxes.count();
        for (let i = 1; i < n; i++) await boxes.nth(i).uncheck();
        if (did.tickets === 0) await shot(page, '05-draw-tickets');
        await acted(page, () => page.click('[data-action="keep"]'));
        did.tickets++;
      }
    } else if (lit > 0 && turns >= 3) {
      if (did.error === 0) {
        // An unlit, unclaimed Route: the message comes from the server's Rule error.
        await page.locator('.hit:not(.lit)').first().click({ force: true });
        const error = await page.locator('[data-error]').textContent().catch(() => null);
        check(Boolean(error), `an illegal Claim shows a message: "${error}"`);
        did.error++;
      }
      await page.locator('.hit.lit').first().click({ force: true });
      check(await mode(page) === 'claim', 'a lit Route opens the claim panel');
      if (did.claim === 0) await shot(page, '06-claim-panel');
      await acted(page, () => page.click('[data-action="claim"]'));
      did.claim++;
    } else {
      const firstFromMarket = turns % 2 === 0;
      const market = page.locator('[data-market]:not(.not-allowed):not(.wild)');
      if (firstFromMarket && await market.count()) { await acted(page, () => market.first().click()); did.market++; }
      else { await acted(page, () => page.click('[data-action="deck"]')); did.deck++; }
      if (await mode(page) === 'second') {
        did.second++;
        if (did.second === 1) await shot(page, '04-second-draw');
        if (await page.locator('[data-market].wild').count() && did.error < 2) {
          await acted(page, () => page.locator('[data-market].wild').first().click());
          const error = await page.textContent('[data-error]');
          check(/Wild card from the Market cannot/.test(error ?? ''), `a Wild second card shows the server's Rule error: "${error}"`);
          did.error++;
        }
        const second = page.locator('[data-market]:not(.not-allowed):not(.wild)');
        if (!firstFromMarket && await second.count()) { await acted(page, () => second.first().click()); did.market++; }
        else { await acted(page, () => page.click('[data-action="deck"]')); did.deck++; }
      }
    }
    turns++;

    if (turns === REOPEN_AT) {
      // Close one Player's page and open their Seat link again.
      const seat2 = seats[1];
      const hand = await seat2.page.textContent('.hand');
      const me = await seat2.page.getAttribute('.table', 'data-me');
      await seat2.page.close();
      await seats[0].page.waitForFunction((id) => !document.querySelector(`[data-seat="${id}"] .online.on`), me);
      check(true, `${seat2.name} shows as not connected on the other pages`);
      await openSeat(seat2);
      check(await seat2.page.getAttribute('.table', 'data-me') === me, `${seat2.name} returns to the same Seat (${me})`);
      check(await seat2.page.textContent('.hand') === hand, `${seat2.name} sees the same Train cards after reopening`);
      check((await seat2.page.textContent('.who'))?.includes(seat2.name), `${seat2.name}'s name is in the header`);
      await shot(seat2.page, '07-reopened');
      did.reopen++;
    }
    if (turns === RESTART_AT && !CAN_RESTART) {
      console.log('SKIPPED the server restart check: BASE_URL names a server this test did not start.');
    }
    if (turns === RESTART_AT && CAN_RESTART) {
      // Restart the server: every page reconnects to the same Seat by itself.
      const before = await Promise.all(seats.map((s) => s.page.textContent('.hand')));
      restarting = true;
      await stopServer();
      await seats[0].page.waitForSelector('[data-offline]');
      await shot(seats[0].page, '08-offline');
      await startServer();
      for (const s of seats) await s.page.waitForSelector('[data-offline]', { state: 'detached', timeout: 20000 });
      await sleep(200);
      restarting = false;
      const after = await Promise.all(seats.map((s) => s.page.textContent('.hand')));
      check(after.every((h, i) => h === before[i]), 'after a server restart every Player has the same Train cards');
      did.restart++;
    }
    if (turns === 40) await shot(page, '09-mid-game');
  }
  check(turns >= 10, `played ${turns} Turns (10 or more)`);
  for (const k of ['market', 'deck', 'claim', 'tickets', 'second', 'reopen', ...(CAN_RESTART ? ['restart'] : [])]) check(did[k] > 0, `${k}: ${did[k]}`);
  check(did.titles > turns / 2, `the active page said "Your Turn" and another said "Waiting for" on ${did.titles} Turns`);
  const ends = await Promise.all(seats.map((s) => s.page.evaluate(() => document.body.dataset.screen)));
  check(ends.every((e) => e === 'end'), `every Player reached the end screen after ${turns} Turns (${ends})`);
  for (const s of seats) {
    const rows = await s.page.locator('.scores tbody tr').count();
    check(rows === 3, `${s.name}'s end screen ranks ${rows} Players`);
    const turnsLine = await s.page.textContent('.end p');
    check(/Seed \d+\./.test(turnsLine ?? ''), `${s.name}'s end screen shows the Seed: "${turnsLine}"`);
  }
  console.log(await seats[0].page.textContent('.end h1'));
  for (const s of seats) await shot(s.page, `10-end-${s.name}`);
} catch (e) {
  check(false, `the run threw: ${e.message}`);
  for (const s of seats) if (s.page && !s.page.isClosed()) await shot(s.page, `error-${s.name}`).catch(() => {});
} finally {
  await browser.close();
  await stopServer();
  rmSync(dataDir, { recursive: true, force: true });
}
console.log(`Server: ${BASE_URL ? 'already running' : WRANGLER ? 'wrangler dev' : 'Node'} at ${base}`);
for (const p of problems) check(false, p);
check(problems.length === 0, 'no console errors or warnings');
console.log(`Expected console errors while the server was down: ${expected.length}`);
const counts = new Map();
for (const c of checks) counts.set(c, (counts.get(c) ?? 0) + 1);
console.log([...counts].map(([c, n]) => (n > 1 ? `${c} (x${n})` : c)).join('\n'));
if (checks.some((c) => c.startsWith('FAIL'))) console.log(`Server log:\n${serverLog}`);
console.log(`Screenshots: ${shots}`);
process.exit(checks.some((c) => c.startsWith('FAIL')) ? 1 : 0);
