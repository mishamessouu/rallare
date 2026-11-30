// Prints the balance numbers of a Map. Run from the repo root:
//   npm run balance -w @rallare/maps            (the US Map)
//   npm run balance -w @rallare/maps -- FILE    (any Map file)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { GameMap, Route } from '@rallare/engine';
import { validateMap } from '../src/validate.ts';

// Copies of engine values (CARD_COLORS, DEFAULT_RULES): a value import from the engine would stop `node` running this file.
const COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'black', 'white'] as const;
const PLAYERS = 4;
const TRAIN_PIECES = 45;
const FINAL_ROUND_AT = 2;
const STARTING_HAND = 4;

const file = process.argv[2] ? resolve(process.env.INIT_CWD ?? '.', process.argv[2]) : new URL('../us.json', import.meta.url);
const map = JSON.parse(readFileSync(file, 'utf8')) as GameMap;
const sum = (routes: Route[]) => routes.reduce((s, r) => s + r.length, 0);
const bar = (n: number) => '#'.repeat(n);
const pad = (s: string | number, n: number) => String(s).padEnd(n);
const num = (s: string | number, n: number) => String(s).padStart(n);

const problems = validateMap(map);
const doubles = map.routes.filter((r) => r.parallel !== undefined);
console.log(`Map ${map.name}: ${map.cities.length} Cities, ${map.routes.length} Routes `
  + `(${doubles.length / 2} Double routes), ${map.tickets.length} Destination tickets`);
console.log(`Validator: ${problems.length === 0 ? 'no problems' : problems.map((p) => p.message).join('; ')}`);

console.log('\nRoute length by colour (one unit = one Slot = one Train piece)');
const byColor = COLORS.map((c) => {
  const routes = map.routes.filter((r) => r.color === c);
  return { c, total: sum(routes), routes: routes.length, longest: Math.max(0, ...routes.map((r) => r.length)) };
});
for (const { c, total, routes, longest } of byColor) {
  console.log(`  ${pad(c, 7)}${num(total, 4)}  ${pad(bar(total), 30)}${routes} Routes, longest ${longest}`);
}
const totals = byColor.map((x) => x.total);
const mean = sum(map.routes.filter((r) => r.color !== 'grey')) / COLORS.length;
console.log(`  card colours: min ${Math.min(...totals)}, max ${Math.max(...totals)}, mean ${mean.toFixed(1)}`);
const grey = map.routes.filter((r) => r.color === 'grey');
const total = sum(map.routes);
console.log(`  ${pad('grey', 7)}${num(sum(grey), 4)}  ${grey.length} Routes, ${pct(sum(grey), total)} of all length`);
console.log(`  ${pad('total', 7)}${num(total, 4)}`);

console.log('\nTrain pieces against Route length');
// With 2 or 3 Players only one Route of each Double route can be claimed.
const oneOfEachDouble = total - sum(doubles) / 2;
for (const players of [4, 3, 2]) {
  const open = players === 4 ? total : oneOfEachDouble;
  const pieces = players * TRAIN_PIECES;
  console.log(`  ${players} Players x ${TRAIN_PIECES} = ${num(pieces, 3)} pieces, ${num(open, 3)} length open: `
    + `${(open / pieces).toFixed(2)} length per piece`);
}

console.log('\nRoute length histogram');
for (let length = 1; length <= 6; length++) {
  const n = map.routes.filter((r) => r.length === length).length;
  console.log(`  ${length} | ${pad(bar(n), 30)}${n}`);
}
const meanLength = total / map.routes.length;
console.log(`  mean ${meanLength.toFixed(2)}`);

console.log('\nDestination ticket points');
const points = map.tickets.map((t) => t.points).sort((a, b) => a - b);
const bands = [['short', 1, 8], ['medium', 9, 15], ['long', 16, Infinity]] as const;
for (const [name, lo, hi] of bands) {
  const inBand = points.filter((p) => p >= lo && p <= hi);
  console.log(`  ${pad(name, 7)}${pad(hi === Infinity ? `${lo}+` : `${lo}-${hi}`, 6)}${pad(bar(inBand.length), 14)}${inBand.length}`);
}
console.log(`  min ${points[0]}, median ${points[Math.floor(points.length / 2)]}, max ${points.at(-1)}`);
const perCity = new Map<string, number>();
for (const t of map.tickets) for (const c of [t.a, t.b]) perCity.set(c, (perCity.get(c) ?? 0) + 1);
const counts = map.cities.map((c) => perCity.get(c.id) ?? 0);
console.log(`  Destination tickets per City: min ${Math.min(...counts)}, max ${Math.max(...counts)}`);

console.log('\nPacing estimate for a four-Player Game (an estimate, the random-play test measures Turns)');
// The Game ends when one Player is down to FINAL_ROUND_AT pieces. The fastest Player sets the pace.
const placed = TRAIN_PIECES - FINAL_ROUND_AT;
const claims = Math.ceil(placed / meanLength);
const draws = Math.ceil((placed - STARTING_HAND) / 2);
const turns = (claims + draws + 1) * PLAYERS;
console.log(`  ${placed} pieces at mean length ${meanLength.toFixed(2)}: ${claims} Claims + ${draws} draws `
  + `+ 1 Final round Turn = ${claims + draws + 1} Turns per Player`);
console.log(`  ${turns} Turns in all; 30 minutes allows ${(1800 / turns).toFixed(1)} seconds per Turn`);

function pct(part: number, whole: number): string {
  return `${Math.round((100 * part) / whole)}%`;
}
