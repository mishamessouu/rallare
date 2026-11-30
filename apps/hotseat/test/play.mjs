// Plays the hot-seat table in a headless browser: three Players, the starting
// ticket choice, then Turns until the Game ends (or MAX_TURNS). It checks the
// screens, a rule error message, the second-draw state, and the console, and
// saves screenshots to test/shots/.
// Run from the repo root: npm run test:play -w apps/hotseat
// Needs the Chromium that matches playwright-core, installed once with
// `npx playwright-core install chromium-headless-shell` from the repo root.
// Set PLAYWRIGHT_BROWSERS_PATH if it is not in the platform's default cache.
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

import { chromium } from './chromium.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const shots = fileURLToPath(new URL('shots/', import.meta.url));
mkdirSync(shots, { recursive: true });
const MAX_TURNS = Number(process.env.MAX_TURNS ?? 400);

const server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`console ${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));

const checks = [];
function check(ok, what) {
  checks.push(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) console.error(`FAIL ${what}`);
}
const screen = () => page.evaluate(() => document.body.dataset.screen);
const mode = () => page.evaluate(() => document.querySelector('.table')?.getAttribute('data-mode') ?? null);
const shot = (name) => page.screenshot({ path: `${shots}${name}.png` });

try {
  await page.goto(url);
  // Start: three Players, a fixed Seed so the run repeats.
  for (const [i, name] of ['Anna', 'Bea', 'Cem'].entries()) await page.fill(`[data-seat-name="${i}"]`, name);
  await page.fill('[data-seed]', '2026');
  await shot('01-start');
  await page.click('[data-action="start"]');
  check(await screen() === 'cover', 'Start leads to the cover');
  await shot('02-cover');

  // Starting tickets: each Player behind the cover, keep 2 of 3.
  for (let i = 0; i < 3; i++) {
    const name = await page.textContent('.cover h1');
    await page.click('[data-action="reveal"]');
    check(await mode() === 'tickets', `${name}: starting ticket choice shows`);
    if (i === 0) {
      // Keeping 1 is too few: the message table must explain.
      const boxes = page.locator('[data-keep]');
      await boxes.nth(1).uncheck();
      await boxes.nth(2).uncheck();
      await page.click('[data-action="keep"]');
      const error = await page.textContent('[data-error]');
      check(/Keep more Destination tickets/.test(error ?? ''), `too few tickets shows a plain message: "${error}"`);
      await boxes.nth(1).check();
      await page.hover('.ticket-choice >> nth=0');
      await shot('03-starting-tickets');
    } else {
      await page.locator('[data-keep]').nth(2).uncheck();
    }
    await page.click('[data-action="keep"]');
    check(await mode() === 'over', `${name}: tickets kept`);
    await page.click('[data-action="pass"]');
  }

  let turns = 0;
  const did = { market: 0, deck: 0, claim: 0, tickets: 0, error: 0, second: 0 };
  while (turns < MAX_TURNS && await screen() === 'cover') {
    await page.click('[data-action="reveal"]');
    check(await screen() === 'table', 'the cover reveals the table');
    if (turns === 40) {
      await page.hover('.tickets li >> nth=0');
      await shot('08-mid-game');
    }
    const m = await mode();
    if (m === 'tickets') {
      await page.click('[data-action="keep"]');
    } else {
      const lit = await page.locator('.hit.lit').count();
      if (turns === 2 || (turns > 10 && turns % 15 === 0 && await page.locator('[data-action="draw-tickets"]:not(.not-allowed)').count())) {
        // Draw Destination tickets, keep only the first.
        await page.click('[data-action="draw-tickets"]');
        if (await mode() === 'tickets') {
          const boxes = page.locator('[data-keep]');
          const n = await boxes.count();
          for (let i = 1; i < n; i++) await boxes.nth(i).uncheck();
          if (did.tickets === 0) await shot('06-draw-tickets');
          await page.click('[data-action="keep"]');
          did.tickets++;
        }
      } else if (lit > 0 && turns >= 3) {
        // Claim the first lit Route with the proposed cards.
        if (did.error === 0) {
          // First click an unlit, unclaimed Route: the message must say why.
          const unlit = page.locator('.hit:not(.lit)').first();
          await unlit.click({ force: true });
          const error = await page.locator('[data-error]').textContent().catch(() => null);
          check(Boolean(error), `an illegal Claim shows a message: "${error}"`);
          did.error++;
        }
        await page.locator('.hit.lit').first().click({ force: true });
        check(await mode() === 'claim', 'a lit Route opens the claim panel');
        if (did.claim === 0) await shot('07-claim-panel');
        await page.click('[data-action="claim"]');
        did.claim++;
      } else {
        // Draw two Train cards: first from the Market on even Turns, else the Deck.
        const firstFromMarket = turns % 2 === 0;
        const market = page.locator('[data-market]:not(.not-allowed):not(.wild)');
        if (firstFromMarket && await market.count()) { await market.first().click(); did.market++; }
        else { await page.click('[data-action="deck"]'); did.deck++; }
        if (await mode() === 'second') {
          did.second++;
          if (did.second === 1) await shot('04-second-draw');
          // A Wild card in the Market cannot be the second card.
          if (await page.locator('[data-market].wild').count() && did.error < 2) {
            await page.locator('[data-market].wild').first().click();
            const error = await page.textContent('[data-error]');
            check(/Wild card from the Market cannot/.test(error ?? ''), `a Wild second card shows a message: "${error}"`);
            did.error++;
          }
          const second = page.locator('[data-market]:not(.not-allowed):not(.wild)');
          if (!firstFromMarket && await second.count()) { await second.first().click(); did.market++; }
          else { await page.click('[data-action="deck"]'); did.deck++; }
        }
      }
    }
    if (await mode() !== 'over' && await mode() !== 'ended') {
      check(false, `Turn ${turns} did not end (mode ${await mode()})`);
      break;
    }
    if (turns === 5) await shot('05-turn-over');
    turns++;
    await page.click('[data-action="pass"]');
  }
  check(turns >= 10, `played ${turns} Turns (10 or more)`);
  check(did.market > 0, `drew ${did.market} cards from the Market`);
  check(did.deck > 0, `drew ${did.deck} cards from the Deck`);
  check(did.claim > 0, `claimed ${did.claim} Routes`);
  check(did.tickets > 0, `drew Destination tickets ${did.tickets} times`);
  check(did.second > 0, `saw the second-draw state ${did.second} times`);
  const ended = await screen() === 'end';
  check(ended, `the Game reached the end screen after ${turns} Turns`);
  if (ended) {
    const shown = Number(await page.getAttribute('[data-turns]', 'data-turns'));
    check(shown === turns, `the end screen counts ${shown} Turns, the Turns played`);
    const ranks = await page.locator('.scores tbody tr').count();
    check(ranks === 3, `the end screen ranks ${ranks} Players`);
    console.log(await page.textContent('.end h1'));
    await shot('09-end');
  }
} catch (e) {
  check(false, `the run threw: ${e.message}`);
  await shot('error').catch(() => {});
} finally {
  await browser.close();
  await server.close();
}
for (const p of problems) check(false, p);
check(problems.length === 0, 'no console errors or warnings');
const counts = new Map();
for (const c of checks) counts.set(c, (counts.get(c) ?? 0) + 1);
console.log([...counts].map(([c, n]) => (n > 1 ? `${c} (x${n})` : c)).join('\n'));
console.log(`Screenshots: ${shots}`);
process.exit(checks.some((c) => c.startsWith('FAIL')) ? 1 : 0);
