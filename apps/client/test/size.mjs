// Pillar 2: the first download of the 3D Board stays under 1 MB gzip, 3D
// engine included. Sums the gzip size of every file the built page loads
// (board.html and board-assets/), and fails above the budget.
// Run after `npm run build -w apps/client`: npm run size -w apps/client
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const BUDGET = 1024 * 1024;
const dist = fileURLToPath(new URL('../dist/', import.meta.url));

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

let list;
try {
  list = ['board.html', ...files(join(dist, 'board-assets')).map((f) => f.slice(dist.length))];
} catch {
  console.error(`No build in ${dist}. Run: npm run build -w apps/client`);
  process.exit(1);
}
let total = 0;
for (const name of list) {
  const raw = readFileSync(join(dist, name));
  const gz = gzipSync(raw, { level: 9 }).length;
  total += gz;
  console.log(`${(gz / 1024).toFixed(1).padStart(8)} kB gzip  ${(raw.length / 1024).toFixed(1).padStart(8)} kB raw  ${name}`);
}
const ok = total <= BUDGET;
console.log(`${ok ? 'PASS' : 'FAIL'} first download ${(total / 1024).toFixed(1)} kB gzip, budget ${(BUDGET / 1024).toFixed(0)} kB`);
process.exit(ok ? 0 : 1);
