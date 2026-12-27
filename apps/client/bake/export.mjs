// First step of the bake: writes the still parts of the Board to
// art/out/board/, where art/board.py reads them.
//   node apps/client/bake/export.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

const out = fileURLToPath(new URL('../../../art/out/board/', import.meta.url));
mkdirSync(out, { recursive: true });
const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false } });
await server.listen();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log(`page error: ${e.message}`));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/bake/index.html`);
  await page.waitForFunction(() => window.bakeScene, null, { timeout: 60000 });
  const { fields, ...scene } = await page.evaluate(() => window.bakeScene());
  writeFileSync(`${out}fields.png`, Buffer.from(fields.url.split(',')[1], 'base64'));
  writeFileSync(`${out}scene.json`, JSON.stringify({ ...scene, fields: { rect: fields.rect } }));
  console.log(`${scene.placements.length} Props, ${scene.slots.length} Slots, ${scene.land.index.length / 3} triangles of land`);
} finally {
  await browser.close();
  await server.close();
}
