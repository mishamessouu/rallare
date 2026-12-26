// Takes screenshots of the sandbox, for looking at the Board while you work.
//   node apps/client/test/shot.mjs OUT.png ["seed=7&turns=40&pace=0"] [--size=1440x900] [--wait=2500] [--url=/path] [--eval="js"] [--fps]
// It starts its own Vite server on a free port, so several can run at once.
// GPU=1 draws on the real graphics card. Prints every console error and warning.
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../hotseat/test/chromium.mjs';

const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a.startsWith(`--${name}`))?.split('=').slice(1).join('=');
const [out = '/tmp/shot.png', query = 'seed=7&turns=40&pace=0'] = args.filter((a) => !a.startsWith('--'));
const [width, height] = (flag('size') ?? '1440x900').split('x').map(Number);

const root = fileURLToPath(new URL('../', import.meta.url));
const server = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ args: process.env.GPU ? ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => console.log(`page error: ${e.message}`));
  await page.goto(base + (flag('url') ?? `/sandbox.html?${query}`));
  await page.waitForTimeout(Number(flag('wait') ?? 2500));
  const js = flag('eval');
  if (js) { console.log('eval:', JSON.stringify(await page.evaluate(js))); await page.waitForTimeout(700); }
  if (args.includes('--fps')) {
    console.log('frames in 2 s:', await page.evaluate(() => new Promise((done) => {
      let n = 0; const end = performance.now() + 2000;
      const tick = () => { n++; performance.now() < end ? requestAnimationFrame(tick) : done(n); };
      requestAnimationFrame(tick);
    })));
  }
  await page.screenshot({ path: out });
  console.log(out);
} finally {
  await browser.close();
  await server.close();
}
