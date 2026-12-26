// Completes the tutorial in a headless browser, clicking like a learner: it
// reads the coach panel, clicks the part of the table the step lights up, and
// presses Next. It also tries one wrong click, opens the Rules card, and
// follows the links from the hot-seat start page and table. Screenshots of
// every step go to test/shots/tutorial-*.png (not committed).
// Run from the repo root: npm run test:tutorial -w apps/hotseat
// Needs the Chromium that matches playwright-core (see play.mjs).
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

import { chromium } from './chromium.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const shots = fileURLToPath(new URL('shots/', import.meta.url));
mkdirSync(shots, { recursive: true });
const MAX_STEPS = 60;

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
const stepId = () => page.evaluate(() => document.body.dataset.step);
const shot = (name) => page.screenshot({ path: `${shots}tutorial-${name}.png` });

try {
  // The hot-seat start page links to the tutorial.
  await page.goto(url);
  check(await page.locator('[data-learn]').count() === 1, 'the start page shows the tutorial link');
  await page.click('[data-learn]');
  await page.waitForSelector('[data-coach]');
  check(page.url().endsWith('tutorial.html'), 'the link opens the tutorial page');

  const seen = [];
  let triedWrongClick = false;
  let triedRulesCard = false;
  for (let n = 1; n <= MAX_STEPS; n++) {
    const id = await stepId();
    seen.push(id);
    await shot(`${String(n).padStart(2, '0')}-${id}`);
    const finish = page.locator('[data-action="finish"]');
    if (await finish.count() > 0) break;

    if (!triedRulesCard && id === 'turn') {
      // The Rules card opens over the lesson and closes again.
      await page.click('.bar [data-rules-card]');
      check(await page.locator('.rules-card').isVisible(), 'the Rules card opens from the tutorial');
      await shot(`${String(n).padStart(2, '0')}-${id}-rules-card`);
      await page.keyboard.press('Escape');
      check(await page.locator('.rules-card').count() === 0, 'Escape closes the Rules card');
      triedRulesCard = true;
    }

    const next = page.locator('[data-action="next"]');
    if (await next.count() > 0) {
      await next.click();
    } else if (await page.locator('[data-suggested]').count() > 0) {
      // Tick what the lesson says to keep, untick the rest, and keep.
      for (const label of await page.locator('[data-suggested]').all()) {
        const box = label.locator('input');
        const want = (await label.getAttribute('data-suggested')) === 'keep';
        if ((await box.isChecked()) !== want) await box.click();
      }
      await page.click('[data-action="keep"]');
    } else if (await page.locator('.board .hit.lit').count() > 0) {
      await page.locator('.board .hit.lit').first().click();
      await shot(`${String(n).padStart(2, '0')}-${id}-pay`);
      await page.click('[data-action="claim"]');
    } else {
      const target = page.locator('.coach-lit[data-market], .coach-lit[data-action="deck"], .coach-lit[data-action="draw-tickets"]').first();
      check(await target.count() === 1, `step ${id} lights up what to click`);
      if (!triedWrongClick && id === 'drawMarket') {
        // A legal click that is not this step: a hint, and the step stays.
        await page.click('[data-action="deck"]');
        check(await page.locator('[data-hint]').isVisible(), 'a wrong click shows the hint');
        check(await stepId() === id, 'a wrong click does not move the lesson on');
        await shot(`${String(n).padStart(2, '0')}-${id}-hint`);
        triedWrongClick = true;
      }
      await target.click();
    }
    check(await stepId() !== id, `step ${id} moves on`);
  }
  const last = await stepId();
  check(last === 'done', `the tutorial reached its last step (${seen.length} steps: ${seen.join(', ')})`);
  check(await page.locator('.coach-scores').count() === 0, 'the last step shows no score table');

  // The hot-seat table has the help links in its header.
  await page.goto(url);
  await page.click('[data-action="start"]');
  await page.click('[data-action="reveal"]');
  check(await page.locator('.bar [data-how-to-play]').getAttribute('href') === 'tutorial.html', 'the table header links to the tutorial');
  await page.click('.bar [data-rules-card]');
  check(await page.locator('.rules-card').isVisible(), 'the Rules card opens from the table');
  await shot('99-table-rules-card');
  await page.click('[data-rules-close]');
  check(await page.locator('.rules-card').count() === 0, 'the Close button closes the Rules card');
} catch (e) {
  check(false, `the run threw: ${e.message}`);
  await shot('error').catch(() => {});
} finally {
  await browser.close();
  await server.close();
}
for (const p of problems) check(false, p);
check(problems.length === 0, 'no console errors or warnings');
console.log(checks.join('\n'));
console.log(`Screenshots: ${shots}tutorial-*.png`);
process.exit(checks.some((c) => c.startsWith('FAIL')) ? 1 : 0);
