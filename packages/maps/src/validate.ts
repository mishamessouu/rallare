// The Map validator: checks that a Map is data the Rules can play.
// It imports engine types only, so `node` can run the scripts that use it with no build step.
import type { CityId, GameMap, RouteColor } from '@rallare/engine';

export type MapProblemCode =
  | 'badShape'
  | 'duplicateId'
  | 'badCoordinates'
  | 'unknownCity'
  | 'sameCity'
  | 'badLength'
  | 'badColor'
  | 'parallelMissing'
  | 'parallelNotMutual'
  | 'parallelMismatch'
  | 'duplicatePair'
  | 'badPoints'
  | 'disconnected'
  | 'tooFewTickets'
  | 'ticketUnreachable'
  | 'ticketPoints';

/** One thing wrong with a Map. `ids` names the Cities, Routes, or Destination tickets involved. */
export interface MapProblem {
  code: MapProblemCode;
  message: string;
  ids: string[];
}

export interface ValidateOptions {
  /** How far a Destination ticket's points may be from the shortest path length between its Cities. */
  ticketTolerance?: number;
}

export const DEFAULT_TICKET_TOLERANCE = 2;

// A copy of the engine's colours: a value import from the engine would break the `node` scripts.
// The two type checks below fail to compile if this list and RouteColor drift apart.
const ROUTE_COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'black', 'white', 'grey'] as const;
type Listed = (typeof ROUTE_COLORS)[number];
const allListed: [Exclude<RouteColor, Listed>] extends [never] ? true : false = true;
const noneExtra: [Exclude<Listed, RouteColor>] extends [never] ? true : false = true;
void allListed;
void noneExtra;

/** Setup deals 3 Destination tickets to each of up to 4 Players. A copy too; the test compares it with the engine's numbers. */
const MIN_TICKETS = 12;

/**
 * Check a Map, or any value read from Map JSON. Returns the named Map problems;
 * an empty list means the Rules can play the Map. Never throws: input of the
 * wrong shape gives `badShape` problems, and then no other check runs.
 */
export function validateMap(input: unknown, options: ValidateOptions = {}): MapProblem[] {
  const shape = shapeProblems(input);
  if (shape.length > 0) return shape;
  const map = input as GameMap;
  const tolerance = options.ticketTolerance ?? DEFAULT_TICKET_TOLERANCE;
  const problems: MapProblem[] = [];
  const add = (code: MapProblemCode, message: string, ...ids: string[]) => problems.push({ code, message, ids });

  for (const [kind, items] of [['City', map.cities], ['Route', map.routes], ['Destination ticket', map.tickets]] as const) {
    const seen = new Set<string>();
    for (const { id } of items) {
      if (seen.has(id)) add('duplicateId', `${kind} id ${id} is used more than once`, id);
      seen.add(id);
    }
  }

  const cities = new Set(map.cities.map((c) => c.id));
  for (const c of map.cities) {
    // The Map comes from JSON with a cast, so check the real types before any arithmetic.
    if (!(isFiniteNumber(c.lon) && isFiniteNumber(c.lat) && Math.abs(c.lon) <= 180 && Math.abs(c.lat) <= 90)) add('badCoordinates', `City ${c.id} has no real lon/lat`, c.id);
  }

  const routes = new Map(map.routes.map((r) => [r.id, r]));
  for (const r of map.routes) {
    for (const end of [r.a, r.b]) {
      if (!cities.has(end)) add('unknownCity', `Route ${r.id} names unknown City ${end}`, r.id, end);
    }
    if (r.a === r.b) add('sameCity', `Route ${r.id} starts and ends in ${r.a}`, r.id);
    if (!Number.isInteger(r.length) || r.length < 1 || r.length > 6) {
      add('badLength', `Route ${r.id} has length ${r.length}, not a whole number from 1 to 6`, r.id);
    }
    if (!(ROUTE_COLORS as readonly string[]).includes(r.color)) add('badColor', `Route ${r.id} has colour ${r.color}`, r.id);
    if (r.parallel === undefined) continue;
    const other = routes.get(r.parallel);
    if (!other) {
      add('parallelMissing', `Route ${r.id} names unknown parallel Route ${r.parallel}`, r.id, r.parallel);
    } else if (other === r || other.parallel !== r.id) {
      add('parallelNotMutual', `Route ${r.id} points at ${other.id}, which does not point back`, r.id, other.id);
    } else if (sortedPair(r.a, r.b) !== sortedPair(other.a, other.b) || r.length !== other.length) {
      add('parallelMismatch', `Double route ${r.id} and ${other.id} differ in Cities or length`, r.id, other.id);
    }
  }

  // Two Routes between the same Cities must be one Double route that points both ways.
  // Without the links, the Rules would treat them as two Routes and never close one.
  const byPair = new Map<string, string[]>();
  for (const r of map.routes) {
    const key = sortedPair(r.a, r.b);
    byPair.set(key, [...(byPair.get(key) ?? []), r.id]);
  }
  for (const ids of byPair.values()) {
    if (ids.length < 2) continue;
    // Two Routes where one names a parallel Route are left to the parallel checks above.
    const named = ids.some((id) => routes.get(id)?.parallel !== undefined);
    if (ids.length > 2 || !named) add('duplicatePair', `Routes ${ids.join(', ')} join the same Cities but are not one Double route`, ...ids);
  }

  const reached = reachable(map, map.cities[0]?.id);
  const cut = map.cities.filter((c) => !reached.has(c.id)).map((c) => c.id);
  if (cut.length > 0) add('disconnected', `No Route path reaches ${cut.join(', ')}`, ...cut);

  if (map.tickets.length < MIN_TICKETS) {
    add('tooFewTickets', `the Map has ${map.tickets.length} Destination tickets, and four Players need ${MIN_TICKETS}`);
  }
  for (const t of map.tickets) {
    const unknown = [t.a, t.b].filter((end) => !cities.has(end));
    for (const end of unknown) add('unknownCity', `Destination ticket ${t.id} names unknown City ${end}`, t.id, end);
    if (unknown.length > 0) continue;
    if (t.a === t.b) {
      add('sameCity', `Destination ticket ${t.id} starts and ends in ${t.a}`, t.id);
      continue;
    }
    if (!(Number.isSafeInteger(t.points) && t.points > 0)) {
      add('badPoints', `Destination ticket ${t.id} has points ${String(t.points)}, not a whole number above 0`, t.id);
      continue;
    }
    const shortest = shortestLength(map, t.a, t.b);
    if (shortest === null) {
      add('ticketUnreachable', `No Route path joins ${t.a} and ${t.b} for Destination ticket ${t.id}`, t.id);
    } else if (Math.abs(t.points - shortest) > tolerance) {
      add('ticketPoints', `Destination ticket ${t.id} gives ${t.points} points, the shortest path is ${shortest}`, t.id);
    }
  }
  return problems;
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown, empty = false): value is string => typeof value === 'string' && (empty || value !== '');

/**
 * The fields the other checks and the Map's readers depend on: the Map's
 * id and name, the three collections, and in each entry its id, its name
 * or its two Cities. Numbers and colours are left to their own checks.
 */
function shapeProblems(input: unknown): MapProblem[] {
  const problems: MapProblem[] = [];
  const add = (message: string, id: string) => problems.push({ code: 'badShape', message, ids: [id] });
  if (!isObject(input)) return [{ code: 'badShape', message: 'the Map is not a JSON object', ids: [] }];
  if (!isText(input.id)) add('the Map has no id: it needs a non-empty string', 'id');
  if (!isText(input.name, true)) add('the Map has no name: it needs a string', 'name');
  const collections = [
    ['cities', 'City', ['name']],
    ['routes', 'Route', ['a', 'b']],
    ['tickets', 'Destination ticket', ['a', 'b']],
  ] as const;
  for (const [key, kind, fields] of collections) {
    const items = input[key];
    if (!Array.isArray(items)) {
      add(`the Map has no ${key} list`, key);
      continue;
    }
    for (const [i, item] of items.entries()) {
      const where = `${key}[${i}]`;
      if (!isObject(item)) {
        add(`${kind} ${i} in ${key} is not a JSON object`, where);
        continue;
      }
      if (!isText(item.id)) add(`${kind} ${i} in ${key} has no id: it needs a non-empty string`, where);
      const name = isText(item.id) ? item.id : where;
      for (const field of fields) {
        if (!isText(item[field], field === 'name')) add(`${kind} ${name} has no ${field}: it needs a string`, name);
      }
    }
  }
  return problems;
}

/** The smallest total Route length between two Cities, or null when no path joins them. */
export function shortestLength(map: GameMap, from: CityId, to: CityId): number | null {
  const distance = new Map<CityId, number>([[from, 0]]);
  const done = new Set<CityId>();
  for (;;) {
    let here: CityId | undefined;
    for (const [city, d] of distance) {
      if (!done.has(city) && (here === undefined || d < distance.get(here)!)) here = city;
    }
    if (here === undefined) return null;
    if (here === to) return distance.get(here)!;
    done.add(here);
    for (const r of map.routes) {
      const next = r.a === here ? r.b : r.b === here ? r.a : undefined;
      if (next === undefined || !(r.length > 0)) continue;
      const d = distance.get(here)! + r.length;
      if (d < (distance.get(next) ?? Infinity)) distance.set(next, d);
    }
  }
}

function reachable(map: GameMap, start: CityId | undefined): Set<CityId> {
  const seen = new Set<CityId>();
  const queue = start === undefined ? [] : [start];
  for (let city = queue.pop(); city !== undefined; city = queue.pop()) {
    if (seen.has(city)) continue;
    seen.add(city);
    for (const r of map.routes) {
      if (r.a === city) queue.push(r.b);
      if (r.b === city) queue.push(r.a);
    }
  }
  return seen;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function sortedPair(a: string, b: string): string {
  return JSON.stringify(a < b ? [a, b] : [b, a]);
}
