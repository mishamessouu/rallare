// Plays the tutorial in a real browser, clicking where the pointer points,
// and saves a picture of every step.
//   node test/tutorial-play.mjs [out folder] [--size=390x844]
// Set GPU=1 to draw on the machine's graphics card (much faster).
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const args = process.argv.slice(2);
const out = args.find((a) => !a.startsWith('--')) ?? '/tmp/tutorial';
const [width, height] = (args.find((a) => a.startsWith('--size='))?.slice(7) ?? '1440x900').split('x').map(Number);
mkdirSync(out, { recursive: true });

const root = fileURLToPath(new URL('../', import.meta.url));
const server = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false } });
await server.listen();
const browser = await chromium.launch({ args: process.env.GPU ? ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tutorial`);
  await page.waitForSelector('[data-coach]', { timeout: 30000 });
  await page.waitForTimeout(1500);

  const now = () => page.evaluate(() => {
    const card = document.querySelector('[data-coach]');
    const ring = document.querySelector('.tut-pointer:not([hidden])')?.getBoundingClientRect();
    return {
      step: card?.dataset.coach, watching: card?.dataset.watching === 'true',
      next: Boolean(document.querySelector('[data-coach-action="next"]')),
      at: ring ? { x: ring.x + ring.width / 2, y: ring.y + ring.height / 2 } : null,
    };
  });
  const seen = [];
  let clicks = 0;
  for (let guard = 0; guard < 120; guard++) {
    const { step, watching, next, at } = await now();
    if (seen.at(-1) !== step) {
      await page.waitForTimeout(900);
      seen.push(step);
      clicks = 0;
      await page.screenshot({ path: `${out}/${String(seen.length).padStart(2, '0')}-${step}.png` });
      if (step === 'scores') break;
      continue;
    }
    if (watching) { await page.waitForTimeout(250); continue; }
    if (next) await page.click('[data-coach-action="next"]');
    else if (at) {
      if (clicks === 1) await page.screenshot({ path: `${out}/${String(seen.length).padStart(2, '0')}-${step}-b.png` });
      await page.mouse.click(at.x, at.y);
      clicks++;
    }
    if (clicks > 8) { problems.push(`step ${step}: clicking where the pointer points does not finish it`); break; }
    await page.waitForTimeout(350);
    if (step === 'skipAhead') { await page.waitForTimeout(2200); await page.screenshot({ path: `${out}/rush.png` }); }
  }
  console.log(`${seen.length} steps: ${seen.join(', ')}`);
  if (seen.at(-1) !== 'scores') problems.push('the tutorial did not reach its last step');
  else {
    await page.waitForTimeout(3000);
    await page.locator('[data-action="skip-ending"]').click({ timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/end.png` });
    if (await page.locator('[data-coach-action="create"]').count() !== 1) problems.push('no way on to a Room at the end');
  }
} finally {
  await browser.close();
  await server.close();
}
for (const p of problems) console.log(`PROBLEM ${p}`);
process.exitCode = problems.length > 0 ? 1 : 0;
