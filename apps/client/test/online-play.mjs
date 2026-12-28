// A whole Game in headless browsers against the real server (wrangler dev):
// create a Room, join by link, colours, Ready, start, play to the end, with a
// reload and a server restart on the way, then play again.
//
// Run from the repo root: npm run test:online -w apps/client
// Env: BROWSER=webkit (Safari's engine) or firefox, GPU=1 (the 3D board on the real graphics card;
// without it the Photo board, as in CI), PLAYERS=2..4 (default 3),
// MAX_TURNS=n (stop early and skip the end), SKIP_BUILD=1 (use the last build),
// PORT, SHOTS=folder. Screenshots go to apps/client/test/shots/.
// With BROWSER=webkit on Linux a screenshot of the 3D board can spoil the ground in every later one (black, with
// Colour symbols). The game does not do that: with one screenshot at the end it was right in 28 of 28 Games.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from 'playwright-core';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const shots = process.env.SHOTS ?? fileURLToPath(new URL('shots/', import.meta.url));
const PORT = Number(process.env.PORT ?? 8142);
const MAX_TURNS = Number(process.env.MAX_TURNS ?? Infinity);
const NAMES = ['Anna', 'Bea', 'Cem', 'Dag'].slice(0, Number(process.env.PLAYERS ?? 3));
const base = `http://127.0.0.1:${PORT}`;
const state = mkdtempSync(join(tmpdir(), 'rallare-online-'));
mkdirSync(shots, { recursive: true });

if (!process.env.SKIP_BUILD && spawnSync('npm', ['run', 'build'], { cwd: repo, stdio: 'inherit' }).status !== 0) process.exit(1);

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
let failed = 0;
function check(ok, what) {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
}

// ---- The server ----

let server = null;
let serverLog = '';
async function startServer() {
  server = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', String(PORT), '--inspector-port', String(PORT + 1000), '--persist-to', state], { cwd: join(repo, 'apps/server'), detached: true });
  for (const out of [server.stdout, server.stderr]) out.on('data', (d) => { serverLog += d; });
  for (let i = 0; i < 300; i++) {
    try { if ((await fetch(base)).ok) return; } catch { /* not up yet */ }
    await sleep(100);
  }
  throw new Error('the server did not start');
}
async function stopServer() {
  if (!server) return;
  const exited = new Promise((done) => server.once('exit', done));
  process.kill(-server.pid, 'SIGTERM'); // wrangler and its workerd
  await exited;
  server = null;
}

// ---- The browsers ----

const browser = process.env.BROWSER === 'webkit' ? await webkit.launch() : process.env.BROWSER === 'firefox' ? await firefox.launch() : await chromium.launch({ args: process.env.GPU ? ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] : ['--disable-gpu'] });
const problems = [];
/** True while the server is down on purpose: a refused Connection is no problem then. */
let serverDown = false;

/** One person in their own browser. `games` are the Game messages they received. */
async function person(name, url) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const p = { name, page, games: [] };
  page.on('console', (m) => { if (m.type() === 'error' && !(serverDown && /WebSocket|ERR_|Failed to load resource|establish a connection/.test(m.text()))) problems.push(`${name}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`${name}: ${e.stack}`));
  page.on('websocket', (ws) => ws.on('framereceived', ({ payload }) => {
    const message = JSON.parse(String(payload));
    if (message.type === 'game') p.games.push(message);
  }));
  await page.goto(url);
  return p;
}

const shot = (p, name) => p.page.screenshot({ path: join(shots, `${name}.png`) });
const last = (p) => p.games.at(-1);
const mode = (p) => p.page.evaluate(() => document.querySelector('[data-mode]')?.getAttribute('data-mode') ?? null);
/** Clicks without waiting for animations to rest. The element must be there and enabled. */
const click = (p, selector) => p.page.locator(selector).first().dispatchEvent('click');

async function until(what, test, timeout = 30_000) {
  const end = Date.now() + timeout;
  while (!(await test())) {
    if (Date.now() > end) throw new Error(`waited too long for ${what}`);
    await sleep(20);
  }
}

/** Does something and waits for the Game message that answers it. */
async function acted(p, what, action) {
  const before = p.games.length;
  await action();
  await until(`the answer to ${what} by ${p.name}`, () => p.games.length > before);
}

/** The Actions this person may send now, once their own page shows it too. */
const canAct = (p) => (last(p)?.legal.length ?? 0) > 0;

async function keepTickets(p) {
  await p.page.waitForSelector('[data-keep]', { timeout: 30_000 });
  for (const ticket of await p.page.locator('[data-keep]').all()) await ticket.dispatchEvent('click');
  await p.page.waitForSelector('[data-action="keep"]:not(:disabled)');
  await acted(p, 'keeping tickets', () => click(p, '[data-action="keep"]'));
}

/** Plays one Turn through the buttons a person uses. */
async function turn(p, did) {
  await until(`${p.name}'s Turn on screen`, async () => ['turn', 'second'].includes(await mode(p)));
  if (await p.page.locator('[data-action="claimable-list"]').count()) {
    await click(p, '[data-action="claimable-list"]');
    // The longest Route gives the most points and ends the Game soonest.
    await p.page.locator('.claimable-pop [data-route]').first().waitFor({ state: 'attached' });
    await click(p, '.claimable-pop [data-route]');
    await p.page.locator('[data-action="claim"]').waitFor({ state: 'attached' });
    if (did.claims === 0) await shot(p, '05-claim');
    await acted(p, 'a Claim', () => click(p, '[data-action="claim"]'));
    did.claims++;
    return;
  }
  for (let draws = 0; draws < 2 && canAct(p); draws++) {
    const { legal } = last(p);
    if (draws > 0) await until('the second draw on screen', async () => (await mode(p)) === 'second');
    if (legal.some((a) => a.type === 'drawDeck')) await acted(p, 'a Deck draw', () => click(p, '[data-action="deck"]'));
    else await acted(p, 'a Market draw', () => click(p, `[data-market="${legal.find((a) => a.type === 'drawMarket').index}"]`));
    did.draws++;
  }
}

/** No Game message shows a Destination ticket that is not the receiver's own, or anything else the server keeps. */
function hiddenProblems(p) {
  const found = [];
  for (const { final, view, ...rest } of p.games) {
    const { me, ticketsCompleted: _, ...others } = view;
    const text = JSON.stringify({ rest, others });
    if (/"(hand|deck|rng|seed|discard|ticketPile|token|pendingTickets)":/.test(text)) found.push('a hidden field');
    if (final) continue;
    const own = new Set([...me.tickets, ...me.pendingTickets]);
    for (const q of people) {
      if (q === p) continue;
      for (const id of [...last(q).view.me.tickets]) if (!own.has(id) && text.includes(`"${id}"`)) found.push(`ticket ${id} of ${q.name}`);
    }
  }
  return found;
}

const people = [];
try {
  await startServer();

  // Create, join by link, colours, Ready, start.
  const anna = await person(NAMES[0], base);
  people.push(anna);
  await anna.page.fill('[data-name]', NAMES[0]);
  await shot(anna, '01-home');
  await anna.page.press('[data-name]', 'Enter');
  await anna.page.waitForSelector('[data-join-link]');
  const link = await anna.page.inputValue('[data-join-link]');
  check(/\/r\/[A-Z]{5}$/.test(link), `the front page creates a Room: ${link}`);
  for (const name of NAMES.slice(1)) {
    const friend = await person(name, link);
    people.push(friend);
    await friend.page.waitForSelector('[data-join-name]');
    if (name === NAMES[1]) await shot(friend, '02-join');
    await friend.page.fill('[data-join-name]', name);
    await friend.page.press('[data-join-name]', 'Enter');
    await friend.page.waitForSelector('[data-action="ready"]');
  }
  const bea = people[1];
  const free = bea.page.locator('[data-color]:not(:disabled)').last();
  const color = await free.getAttribute('data-color');
  await free.dispatchEvent('click');
  for (const friend of people.slice(1)) await click(friend, '[data-action="ready"]');
  await anna.page.waitForSelector('[data-action="start"]:not(:disabled)');
  await shot(anna, '03-lobby');
  await click(anna, '[data-action="start"]');
  await until('the Game on every screen', () => people.every((p) => p.games.length > 0));
  check(last(anna).seats[1].color === color, `Bea plays in the colour she chose (${color})`);
  const stranger = await person('Eve', link);
  await stranger.page.waitForFunction(() => document.body.dataset.screen === 'gone');
  check(true, 'a stranger who opens the link sees that a Game runs');

  for (const p of people) await keepTickets(p);
  await shot(anna, '04-start');

  // Play.
  const did = { claims: 0, draws: 0 };
  let reloaded = false;
  let restarted = false;
  while (!people.every((p) => last(p).final) && last(anna).turns < MAX_TURNS) {
    const p = people.find(canAct);
    if (!p) { await sleep(20); continue; }
    const { turns } = last(p);
    if (last(p).view.me.pendingTickets.length > 0) await keepTickets(p); else await turn(p, did);
    await until('everybody to see the Turn', () => people.every((q) => last(q).turns > turns || last(q).final));

    if (!reloaded && turns >= 6) {
      reloaded = true;
      const before = JSON.stringify(last(bea).view);
      await bea.page.reload();
      await until('Bea to be back', () => last(bea).seats.every((s) => s.connected) && last(bea).you === 's1');
      check(JSON.stringify(last(bea).view) === before, 'a reload comes back to the same Seat and the same Game');
      check((await bea.page.waitForSelector('[data-mode]')) !== null, 'and shows the table');
    }
    if (!restarted && turns >= 12) {
      restarted = true;
      const before = JSON.stringify(last(anna).view);
      const counts = people.map((q) => q.games.length);
      serverDown = true;
      await stopServer();
      await startServer();
      await until('everybody to Reconnect', () => people.every((q, i) => q.games.length > counts[i] && last(q).seats.every((s) => s.connected)));
      serverDown = false;
      check(JSON.stringify(last(anna).view) === before, 'a server restart keeps the Game, and everybody comes back by themselves');
    }
    if (turns === 40) await shot(anna, '06-middle');
  }
  const { turns, final } = last(anna);
  console.log(`played ${turns} Turns: ${did.claims} Claims, ${did.draws} draws`);
  for (const p of people) {
    const found = hiddenProblems(p);
    check(found.length === 0, `${p.name} never received another Player's cards (${p.games.length} messages) ${[...new Set(found)].join(', ')}`);
  }

  if (final) {
    for (const p of people) {
      await p.page.waitForFunction(() => document.body.dataset.screen === 'end');
      const skip = p.page.locator('[data-action="skip-ending"]');
      if (await skip.count()) await skip.dispatchEvent('click').catch(() => {});
      await p.page.waitForSelector('[data-action="again"]', { timeout: 60_000 });
    }
    await sleep(1500);
    await shot(anna, '07-end');
    check(await anna.page.locator('[data-rank]').count() === people.length, 'the End screen ranks every Player');
    for (const p of people) await click(p, '[data-action="again"]');
    // Play again makes everybody Ready, so the Host can start at once.
    await anna.page.waitForSelector('[data-action="start"]:not(:disabled)');
    await click(anna, '[data-action="start"]');
    await until('the second Game', () => people.every((p) => !last(p).final && last(p).turns === 0));
    check(true, 'Play again starts a new Game in the same Room');
  }
} catch (e) {
  check(false, e.stack);
  for (const p of people) await shot(p, `error-${p.name}`).catch(() => {});
  console.log(serverLog.slice(-3000));
} finally {
  await browser.close();
  await stopServer();
  rmSync(state, { recursive: true, force: true });
}
check(problems.length === 0, `no console errors ${[...new Set(problems)].slice(0, 5).join('\n')}`);
console.log(`Screenshots: ${shots}`);
process.exit(failed ? 1 : 0);
