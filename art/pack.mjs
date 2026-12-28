// Makes the small model files the Board loads: art/out/light/*.glb (from Blender) to
// apps/client/public/models/*.glb, with meshopt compression.
//   node art/pack.mjs            every model
//   node art/pack.mjs loco pine  only these
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const from = fileURLToPath(new URL('out/light/', import.meta.url));
const to = fileURLToPath(new URL('../apps/client/public/models/', import.meta.url));
const cli = fileURLToPath(new URL('../node_modules/gltfpack/cli.js', import.meta.url));
mkdirSync(to, { recursive: true });

const names = process.argv.length > 2 ? process.argv.slice(2) : readdirSync(from).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4));
for (const name of names) {
  // -cc: meshopt compression. -kn -km: keep the names `clay` and `tint`.
  const run = spawnSync(process.execPath, [cli, '-i', `${from}${name}.glb`, '-o', `${to}${name}.glb`, '-cc', '-kn', '-km'], { stdio: ['ignore', 'ignore', 'inherit'] });
  if (run.status !== 0) process.exit(1);
}
const total = readdirSync(to).filter((f) => f.endsWith('.glb')).reduce((n, f) => n + statSync(to + f).size, 0);
console.log(`packed ${names.join(', ')}. All models together: ${(total / 1024).toFixed(0)} kB`);
