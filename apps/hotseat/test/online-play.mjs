// STOP-GAP (issues #42, #58): plays the online mode end to end through the
// Room Lobby. It builds the pages and the server, starts the server with fresh
// storage, and opens one browser context per person. Anna creates a Room on
// the front page and copies its one Join link. Bea, Cem, and Dan open that
// link and type their names; Anna removes Dan's Seat. Bea and Cem choose
// colours and get Ready, Anna starts, and a stranger who opens the link sees
// "Game in progress". The three play to the end screen. Mid-game, one page
// reloads and returns to the same Seat, and the server restarts. After the
// end, "Play again" brings the three back to the Lobby of the same Room. No
// page may receive another Guest's token. Screenshots go to test/shots/.
// Run from the repo root: npm run test:online -w apps/hotseat
// Set SKIP_BUILD=1 to use the last build. Needs the Chromium that matches
// playwright-core (see play.mjs and chromium.mjs). PORT and INSPECTOR_PORT choose the ports
// this test starts on; by default it takes free ones.
//
// Three servers:
// - default: the Node stop-gap server (dist/server/server.js).
// - SERVER=wrangler: the Cloudflare Worker under `wrangler dev`, with fresh
//   local Durable Object storage. The restart check stops and starts
//   `wrangler dev`, so each Room comes back from SQLite storage.
//   npm run test:online:cf -w apps/hotseat
// - BASE_URL=http://127.0.0.1:8787/: a server that already runs. The test
//   cannot restart it, so it skips the restart check and says so.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from './chromium.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const shots = fileURLToPath(new URL('shots/', import.meta.url));
mkdirSync(shots, { recursive: true });
const MAX_TURNS = Number(process.env.MAX_TURNS ?? 400);
const RELOAD_AT = 20;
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
const port = BASE_URL ? null : Number(process.env.PORT ?? await freePort());
const inspectorPort = WRANGLER ? Number(process.env.INSPECTOR_PORT ?? await freePort()) : null;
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
    : spawn(process.execPath, ['dist/server/server.js'], { cwd: root, env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, BOARD_DIR: join(dataDir, 'no-3d') } });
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
const people = new Map(); // name -> { name, context, page, frames: [] }

/** A person with their own browser context, so each keeps their own Guest token. */
async function person(name, viewport = { width: 1500, height: 900 }) {
  const context = await browser.newContext({ viewport });
  const p = { name, context, page: await context.newPage(), frames: [] };
  watch(p);
  people.set(name, p);
  return p;
}

function watch(p) {
  const page = p.page;
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    const line = `${p.name} console ${m.type()}: ${m.text()}`;
    (restarting && /WebSocket/.test(m.text()) ? expected : problems).push(line);
  });
  page.on('pageerror', (e) => problems.push(`${p.name} page error: ${e.message}`));
  // Every WebSocket frame this page receives, to check that no other Guest's token arrives.
  page.on('websocket', (ws) => ws.on('framereceived', (f) => p.frames.push(String(f.payload))));
}

const screen = (page) => page.evaluate(() => document.body.dataset.screen);
const tokenOf = (p, code) => p.page.evaluate((c) => localStorage.getItem(`rallare:guest:${c}`), code);
const lobbyText = (page, sel) => page.locator(sel).textContent();

const mode = (page) => page.evaluate(() => document.querySelector('.table')?.getAttribute('data-mode') ?? document.body.dataset.screen);
const version = (page) => page.evaluate(() => Number(document.body.dataset.version ?? 0));
const shot = (page, name, fullPage = false) => page.screenshot({ path: `${shots}online-${name}.png`, fullPage });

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

let seats = [];
let code = null;
try {
  await startServer();
  // Anna creates a Room on the front page.
  const anna = await person('Anna');
  await anna.context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(base).origin });
  await anna.page.goto(base);
  await anna.page.fill('[data-name]', 'Anna');
  await shot(anna.page, '01-front');
  // The tutorial (#73): the front page links to it, and the server serves it at both addresses.
  check(await anna.page.locator('[data-learn]').count() === 1, 'the front page shows the tutorial link');
  check(await anna.page.locator('[data-learn]').evaluate((a) => a.href) === `${base}tutorial.html`, 'the front page tutorial link points at /tutorial.html');
  for (const path of ['tutorial', 'tutorial.html']) {
    const res = await anna.page.request.get(`${base}${path}`);
    const body = await res.text();
    check(res.ok() && body.includes('<title>How to play | Rallare</title>'), `the server serves the tutorial page at /${path} (${res.status()})`);
  }
  {
    const tab = await anna.context.newPage();
    watch({ name: 'Anna tutorial', page: tab, frames: [] });
    await tab.goto(`${base}tutorial`);
    await tab.waitForSelector('[data-coach]');
    check(true, 'the tutorial page runs from this server');
    await tab.close();
  }
  await anna.page.click('[data-form="create"] button[type=submit]');
  await anna.page.waitForURL(/\/r\/[A-Z2-9]{6}$/);
  await anna.page.waitForFunction(() => document.body.dataset.screen === 'lobby');
  code = new URL(anna.page.url()).pathname.split('/').pop();
  check(/^[A-HJKMNP-Z2-9]{6}$/.test(code), `the Room code has 6 easy characters (${code})`);
  check(!anna.page.url().includes('#'), 'the address no longer shows the token after the Room page opens');
  const link = await anna.page.inputValue('[data-join-link]');
  check(link === `${base}r/${code}`, `the Lobby shows one Join link: ${link}`);
  await anna.page.click('[data-action="copy"]');
  await anna.page.waitForSelector('[data-action="copy"]:text("Copied")');
  check(await anna.page.evaluate(() => navigator.clipboard.readText()) === link, 'Copy puts the Join link on the clipboard');
  check(await anna.page.locator('[data-action="start"]').isDisabled(), 'Start is off with only the Host');

  // Bea, Cem, and Dan open the same Join link and type their own names. Dan is on a phone.
  for (const [name, typed, viewport] of [['Bea', 'Bea'], ['Cem', 'cem'], ['Dan', 'Dan', { width: 390, height: 844 }]]) {
    const p = await person(name, viewport);
    await p.page.goto(link);
    await p.page.waitForFunction(() => document.body.dataset.screen === 'join');
    if (name === 'Bea') await shot(p.page, '02-join');
    if (name === 'Bea') {
      const learn = p.page.locator('[data-learn]');
      check(await learn.count() === 1 && await learn.getAttribute('target') === '_blank', 'the Join screen links to the tutorial in a new tab');
      check(await learn.evaluate((a) => a.href) === `${base}tutorial.html`, 'the Join screen tutorial link points at /tutorial.html, not under /r/');
    }
    await p.page.fill('[data-join-name]', typed);
    await p.page.click('[data-form="join"] button[type=submit]');
    await p.page.waitForFunction(() => document.body.dataset.screen === 'lobby');
  }
  const [bea, cem, dan] = ['Bea', 'Cem', 'Dan'].map((n) => people.get(n));
  check(await bea.page.locator('.lobby-head [data-how-to-play]').count() === 1 && await bea.page.locator('.lobby-head [data-rules-card]').count() === 1,
    'the Lobby shows How to play and the Rules card');
  await anna.page.waitForFunction(() => document.querySelectorAll('.seat:not(.empty) .online.on').length === 4);
  check(await lobbyText(anna.page, '[data-seat-count]') === '4/4 Seats', 'the Lobby shows 4/4 Seats, all connected');
  await shot(dan.page, '03-lobby-phone', true);
  const tokens = await Promise.all([anna, bea, cem, dan].map((p) => tokenOf(p, code)));
  check(tokens.every((t) => /^[0-9a-f]{32}$/.test(t ?? '')) && new Set(tokens).size === 4, 'each browser keeps its own Guest token');

  // Anna removes Dan's Seat before the start.
  await anna.page.click('[data-remove="g4"]');
  await dan.page.waitForSelector('[data-gone="removed"]');
  await anna.page.waitForFunction(() => document.querySelector('[data-seat-count]')?.textContent === '3/4 Seats');
  check(await tokenOf(dan, code) === null, 'a removed Guest forgets their token');
  await dan.context.close();
  people.delete('Dan');

  // Colours: Anna's colour is taken; Bea chooses Lime. Cem fixes his name.
  check(await bea.page.locator('[data-color="#0f9d9a"]').isDisabled(), "Anna's colour is not free for Bea");
  await bea.page.click('[data-color="#8cc63f"]');
  await anna.page.waitForFunction(() => document.querySelector('[data-seat="g2"]')?.getAttribute('style')?.includes('#8cc63f'));
  check(true, 'Bea chose Lime, and Anna sees it');
  await cem.page.fill('[data-my-name]', 'Cem');
  await cem.page.press('[data-my-name]', 'Enter');
  await anna.page.waitForFunction(() => document.querySelector('[data-seat="g3"] .seat-name')?.textContent?.startsWith('Cem'));
  check(true, 'Cem renamed himself, and Anna sees it');

  // Ready, then Start.
  check(await anna.page.locator('[data-action="start"]').isDisabled(), 'Start is off until everybody is Ready');
  check(/Bea and Cem/.test(await lobbyText(anna.page, '[data-lobby-status]')), 'the Lobby says who is not Ready');
  await bea.page.click('[data-action="ready"]');
  await cem.page.click('[data-action="ready"]');
  await anna.page.waitForSelector('[data-action="start"]:not([disabled])');
  await shot(anna.page, '04-lobby-ready', true);
  await shot(cem.page, '05-lobby-guest', true);
  await anna.page.click('[data-action="start"]');
  seats = [anna, bea, cem];
  for (const s of seats) await s.page.waitForSelector('.table[data-mode]');
  check(true, 'the Host started the Game: every page shows the table');
  {
    // The game header keeps the help links (#73): How to play in a new tab, and the Rules card over the table.
    const page = bea.page;
    const how = page.locator('.bar [data-how-to-play]');
    check(await how.count() === 1 && await how.getAttribute('target') === '_blank', 'the game header shows How to play, in a new tab');
    check(await how.evaluate((a) => a.href) === `${base}tutorial.html`, 'How to play points at /tutorial.html');
    await page.click('.bar [data-rules-card]');
    check(await page.locator('.rules-card').isVisible(), 'the Rules card opens over the table');
    await shot(page, '05b-rules-card');
    await page.keyboard.press('Escape');
    check(await page.locator('.rules-card').count() === 0, 'Escape closes the Rules card');
  }

  // A stranger who opens the Join link now cannot join.
  {
    const stranger = await person('Stranger');
    await stranger.page.goto(link);
    await stranger.page.waitForSelector('[data-gone="playing"]');
    check(/Game in progress/.test(await stranger.page.textContent('h1')), 'a stranger opening the Join link sees "Game in progress"');
    await shot(stranger.page, '06-stranger');
    await stranger.context.close();
    people.delete('Stranger');
  }

  // Starting tickets: every Player chooses at the same time, on their own screen.
  const modes = await Promise.all(seats.map((s) => mode(s.page)));
  check(modes.every((m) => m === 'tickets'), `all 3 Players choose starting tickets at once (${modes})`);
  {
    const page = seats[0].page;
    const boxes = page.locator('[data-keep]');
    await boxes.nth(1).uncheck();
    await boxes.nth(2).uncheck();
    await acted(page, () => page.click('[data-action="keep"]'));
    const error = await page.textContent('[data-error]');
    check(/Keep more Destination tickets/.test(error ?? ''), `too few tickets shows the server's Rule error: "${error}"`);
    await boxes.nth(1).check();
    await shot(page, '07-starting-tickets');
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

    if (turns === RELOAD_AT) {
      // Bea reloads her page: the browser keeps her Guest token, so she returns to the same Seat.
      const seat2 = seats[1];
      const hand = await seat2.page.textContent('.hand');
      const me = await seat2.page.getAttribute('.table', 'data-me');
      await seat2.page.reload();
      await seat2.page.waitForSelector('.table[data-mode]');
      check(await seat2.page.getAttribute('.table', 'data-me') === me, `${seat2.name} returns to the same Seat after a reload (${me})`);
      check(await seat2.page.textContent('.hand') === hand, `${seat2.name} sees the same Train cards after the reload`);
      check((await seat2.page.textContent('.who'))?.includes(seat2.name), `${seat2.name}'s name is in the header`);
      await seats[0].page.waitForFunction((id) => document.querySelector(`[data-seat="${id}"] .online.on`), me);
      await shot(seat2.page, '08-reloaded');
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
      await shot(seats[0].page, '09-offline');
      await startServer();
      for (const s of seats) await s.page.waitForSelector('[data-offline]', { state: 'detached', timeout: 20000 });
      await sleep(200);
      restarting = false;
      const after = await Promise.all(seats.map((s) => s.page.textContent('.hand')));
      check(after.every((h, i) => h === before[i]), 'after a server restart every Player has the same Train cards');
      did.restart++;
    }
    if (turns === 40) await shot(page, '10-mid-game');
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
  for (const s of seats) await shot(s.page, `11-end-${s.name}`);

  // Play again: Anna goes back to the Lobby of the same Room. Bea and Cem see that, then follow.
  await seats[0].page.click('[data-action="again"]');
  await seats[0].page.waitForFunction(() => document.body.dataset.screen === 'lobby');
  for (const s of seats.slice(1)) await s.page.waitForSelector('[data-back]');
  check(await screen(seats[1].page) === 'end', 'Bea still sees the end screen until she chooses Play again');
  await shot(seats[1].page, '12-end-others-back');
  for (const s of seats.slice(1)) {
    await s.page.click('[data-action="again"]');
    await s.page.waitForFunction(() => document.body.dataset.screen === 'lobby');
  }
  const names = await seats[0].page.$$eval('.seat:not(.empty) .seat-name', (els) => els.map((e) => e.textContent.replace(/\s*\(You\)$/, '').trim()));
  check(names.join(',') === 'Anna,Bea,Cem', `Play again keeps the same Guests in the same Seats (${names})`);
  check(new URL(seats[0].page.url()).pathname === `/r/${code}`, 'Play again stays in the same Room');
  const readyStates = await seats[0].page.$$eval('[data-ready-state]', (els) => els.map((e) => e.getAttribute('data-ready-state')));
  check(readyStates.join(',') === 'true,false,false', `after Play again only the Host is Ready (${readyStates})`);
  await seats[0].page.waitForFunction(() => document.querySelectorAll('.seat:not(.empty) .online.on').length === 3);
  await shot(seats[0].page, '13-lobby-again', true);

  // The Seed arrives only with the Final scores (#57): never in the Lobby, never before the end.
  for (const p of people.values()) {
    const early = p.frames.filter((f) => f.includes('"seed"') && !f.includes('"final":['));
    check(early.length === 0, `${p.name}'s page got the Seed only after the end (${early.length} early)`);
  }

  // No page received another Guest's token, ever.
  const own = new Map();
  for (const p of people.values()) own.set(p.name, await tokenOf(p, code));
  for (const p of people.values()) {
    const text = p.frames.join('\n');
    for (const [name, token] of own) if (name !== p.name && token) check(!text.includes(token), `${p.name}'s page never received ${name}'s token`);
  }
} catch (e) {
  check(false, `the run threw: ${e.message}`);
  for (const s of people.values()) if (s.page && !s.page.isClosed()) await shot(s.page, `error-${s.name}`).catch(() => {});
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
