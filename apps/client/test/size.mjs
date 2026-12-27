// Pillar 2: how much a person downloads. A computer shows one of two boards, so this adds up each of them:
// "first" is what must arrive before the Board is on screen (the small Photo), "all" is every file that board can ask for.
// Run after `npm run build -w apps/client`: npm run size -w apps/client
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const LIMIT = { first: 1024, all: 1536 };
/** Files that only one of the boards loads. */
const ONLY = { photo: /^board\/(photo|trains|extras)\.webp$/, '3d': /^(models\/|assets\/stage-3d|board\/(ground|tabletop)\.)/ };
/** For Cloudflare, and for other sites that show a link to the game. */
const NOT_LOADED = /^(_headers|social\.jpg)$|sandbox/;

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
if (!existsSync(dist)) {
  console.error(`No build in ${dist}. Run: npm run build -w apps/client`);
  process.exit(1);
}
const files = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => `${f.parentPath}/${f.name}`.replaceAll('//', '/').slice(dist.length))
  .filter((name) => !NOT_LOADED.test(name))
  .map((name) => ({ name, kB: gzipSync(readFileSync(dist + name), { level: 9 }).length / 1024 }));
const sum = (list) => list.reduce((n, f) => n + f.kB, 0);

for (const f of files.filter((f) => f.kB > 20).sort((a, b) => b.kB - a.kB)) console.log(`${f.kB.toFixed(0).padStart(6)} kB  ${f.name}`);
for (const [board, other] of [['photo', '3d'], ['3d', 'photo']]) {
  const all = files.filter((f) => !ONLY[other].test(f.name));
  const first = all.filter((f) => /^(index\.html$|assets\/|board\/photo-small)/.test(f.name) && !ONLY[board].test(f.name));
  for (const [what, total] of [['first', sum(first)], ['all', sum(all)]]) {
    const ok = total <= LIMIT[what];
    if (!ok) process.exitCode = 1;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${board} board, ${what}: ${total.toFixed(0)} kB, limit ${LIMIT[what]} kB`);
  }
}
