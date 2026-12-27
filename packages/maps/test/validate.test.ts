import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, FIXED_RULES, type GameMap } from '@rallare/engine';
import { shortestLength, US_MAP, validateMap } from '../src/index.js';
import type { MapProblem, MapProblemCode } from '../src/index.js';

// A small valid Map: a triangle a-b-c with a Double route a-b, and an arm c-d.
function small(): GameMap {
  return {
    id: 'small',
    name: 'Small',
    cities: [
      { id: 'a', name: 'A', lon: 0, lat: 0 },
      { id: 'b', name: 'B', lon: 1, lat: 0 },
      { id: 'c', name: 'C', lon: 0, lat: 1 },
      { id: 'd', name: 'D', lon: 0, lat: 2 },
    ],
    routes: [
      { id: 'r1', a: 'a', b: 'b', length: 2, color: 'red', parallel: 'r2' },
      { id: 'r2', a: 'b', b: 'a', length: 2, color: 'grey', parallel: 'r1' },
      { id: 'r3', a: 'b', b: 'c', length: 3, color: 'blue' },
      { id: 'r4', a: 'a', b: 'c', length: 6, color: 'white' },
      { id: 'r5', a: 'c', b: 'd', length: 1, color: 'grey' },
    ],
    tickets: [
      { id: 't1', a: 'a', b: 'c', points: 5 },
      { id: 't2', a: 'a', b: 'd', points: 6 },
      ...enoughTickets('c', 'd', 1).slice(2),
    ],
  };
}

/** As many Destination tickets as the largest Game deals at the start. */
function enoughTickets(a: string, b: string, points: number): GameMap['tickets'] {
  const count = FIXED_RULES.maxPlayers * DEFAULT_RULES.startingTickets.draw;
  return Array.from({ length: count }, (_, i) => ({ id: `more${i}`, a, b, points }));
}

function broken(change: (map: GameMap) => void): GameMap {
  const map = small();
  change(map);
  return map;
}

const codes = (map: GameMap) => validateMap(map).map((p) => p.code);

describe('validateMap', () => {
  it('finds no problem in a valid Map', () => {
    expect(validateMap(small())).toEqual([]);
  });

  describe('when City ids contain a pipe', () => {
    const map: GameMap = {
      id: 'pairs', name: 'Pairs', tickets: enoughTickets('a', 'c', 1),
      cities: ['a', 'b|c', 'a|b', 'c'].map((id, lon) => ({ id, name: id, lon, lat: 0 })),
      routes: [
        { id: 'west', a: 'a', b: 'b|c', length: 1, color: 'red' },
        { id: 'east', a: 'a|b', b: 'c', length: 1, color: 'blue' },
        { id: 'bridge', a: 'a', b: 'c', length: 1, color: 'grey' },
      ],
    };

    it('accepts single Routes between distinct City pairs', () => {
      expect(validateMap(map)).toEqual([]);
    });

    it('rejects parallel links between those distinct pairs', () => {
      const routes = map.routes.map((route) => ({ ...route }));
      routes[0]!.parallel = 'east';
      routes[1]!.parallel = 'west';
      expect(codes({ ...map, routes })).toContain('parallelMismatch');
    });
  });

  const cases: [string, MapProblemCode, (map: GameMap) => void][] = [
    ['a City id used twice', 'duplicateId', (m) => m.cities.push({ id: 'a', name: 'A2', lon: 3, lat: 3 })],
    ['a Route id used twice', 'duplicateId', (m) => m.routes.push({ id: 'r3', a: 'b', b: 'd', length: 2, color: 'green' })],
    ['a Destination ticket id used twice', 'duplicateId', (m) => m.tickets.push({ id: 't1', a: 'b', b: 'd', points: 4 })],
    ['a City off the globe', 'badCoordinates', (m) => { m.cities[0]!.lat = 95; }],
    ['a Route to an unknown City', 'unknownCity', (m) => { m.routes[2]!.b = 'nowhere'; }],
    ['a Destination ticket to an unknown City', 'unknownCity', (m) => { m.tickets[0]!.b = 'nowhere'; }],
    ['a Route from a City to itself', 'sameCity', (m) => { m.routes[2]!.b = 'b'; }],
    ['a Destination ticket from a City to itself', 'sameCity', (m) => { m.tickets[0]!.b = 'a'; }],
    ['a Route of length 0', 'badLength', (m) => { m.routes[2]!.length = 0; }],
    ['a Route of length 7', 'badLength', (m) => { m.routes[2]!.length = 7; }],
    ['a Route of length 2.5', 'badLength', (m) => { m.routes[2]!.length = 2.5; }],
    ['a Route colour that no Train card has', 'badColor', (m) => { (m.routes[2] as { color: string }).color = 'pink'; }],
    ['a parallel Route that does not exist', 'parallelMissing', (m) => { m.routes[2]!.parallel = 'r99'; }],
    ['a parallel Route that does not point back', 'parallelNotMutual', (m) => { m.routes[1]!.parallel = 'r3'; }],
    ['a Route that is its own parallel Route', 'parallelNotMutual', (m) => { m.routes[2]!.parallel = 'r3'; }],
    ['a Double route between different Cities', 'parallelMismatch', (m) => { m.routes[1]!.b = 'c'; }],
    ['a Double route of two lengths', 'parallelMismatch', (m) => { m.routes[1]!.length = 3; }],
    ['a Double route with both parallel links removed', 'duplicatePair', (m) => { delete m.routes[0]!.parallel; delete m.routes[1]!.parallel; }],
    ['three Routes between the same Cities', 'duplicatePair', (m) => m.routes.push({ id: 'r6', a: 'a', b: 'b', length: 2, color: 'green' })],
    ['a Destination ticket with no points', 'badPoints', (m) => { delete (m.tickets[0] as { points?: number }).points; }],
    ['a Destination ticket with points that are not a whole number', 'badPoints', (m) => { m.tickets[0]!.points = 4.5; }],
    ['a City with a null longitude', 'badCoordinates', (m) => { (m.cities[0] as unknown as { lon: null }).lon = null; }],
    ['a City with a text latitude', 'badCoordinates', (m) => { (m.cities[0] as unknown as { lat: string }).lat = '0'; }],
    ['a City with no Route', 'disconnected', (m) => m.cities.push({ id: 'e', name: 'E', lon: 5, lat: 5 })],
    ['a Destination ticket to a City no Route reaches', 'ticketUnreachable', (m) => {
      m.cities.push({ id: 'e', name: 'E', lon: 5, lat: 5 });
      m.tickets.push({ id: 't3', a: 'a', b: 'e', points: 5 });
    }],
    ['one Destination ticket too few for four Players', 'tooFewTickets', (m) => { m.tickets.pop(); }],
    ['Destination ticket points far from the shortest path', 'ticketPoints', (m) => { m.tickets[0]!.points = 8; }],
  ];

  it.each(cases)('names the problem with %s', (_, code, change) => {
    expect(codes(broken(change))).toContain(code);
  });

  it('names only that problem for each broken Map', () => {
    for (const [what, code, change] of cases) {
      const extra = codes(broken(change)).filter((c) => c !== code && !(code === 'ticketUnreachable' && c === 'disconnected'));
      expect(extra, what).toEqual([]);
    }
  });

  it('names the Routes and Cities involved', () => {
    const problems = validateMap(broken((m) => { m.routes[2]!.b = 'nowhere'; }));
    expect(problems).toEqual([expect.objectContaining({ code: 'unknownCity', ids: ['r3', 'nowhere'] })]);
  });

  it('accepts Destination ticket points within the tolerance', () => {
    const map = broken((m) => { m.tickets[0]!.points = 7; });
    expect(validateMap(map, { ticketTolerance: 2 })).toEqual([]);
    expect(validateMap(map, { ticketTolerance: 1 }).map((p) => p.code)).toEqual(['ticketPoints']);
  });
});

describe('shortestLength', () => {
  it('adds Route lengths along the shortest path', () => {
    expect(shortestLength(small(), 'a', 'c')).toBe(5);
    expect(shortestLength(small(), 'a', 'd')).toBe(6);
  });

  it('is null when no path joins the Cities', () => {
    const map = broken((m) => m.cities.push({ id: 'e', name: 'E', lon: 5, lat: 5 }));
    expect(shortestLength(map, 'a', 'e')).toBeNull();
  });
});

describe('validateMap on Map JSON of the wrong shape', () => {
  // Each case starts from a fresh copy of the US Map, as Map JSON from a file would.
  type MapJson = { cities: unknown[]; routes?: unknown[]; tickets: unknown[] };
  const usCopy = (): MapJson => JSON.parse(JSON.stringify(US_MAP)) as MapJson;
  const cases: [string, (map: ReturnType<typeof usCopy>) => void, string[]][] = [
    ['a Destination ticket with no id', (m) => { delete (m.tickets[0] as { id?: string }).id; }, ['tickets[0]']],
    ['a City with no name', (m) => { delete (m.cities[0] as { name?: string }).name; }, [String((US_MAP.cities[0]!).id)]],
    ['no routes collection', (m) => { delete m.routes; }, ['routes']],
    ['a City that is null', (m) => { m.cities[0] = null; }, ['cities[0]']],
  ];

  it.each(cases)('names a badShape problem, and no other, for %s', (_, change, ids) => {
    const map = usCopy();
    change(map);
    let problems: MapProblem[] = [];
    expect(() => { problems = validateMap(map); }).not.toThrow();
    expect(problems).toEqual([expect.objectContaining({ code: 'badShape', ids })]);
  });

  it('names a badShape problem for input that is not a Map object', () => {
    for (const input of [null, [], 'us', 7]) {
      expect(validateMap(input).map((p) => p.code)).toEqual(['badShape']);
    }
  });

  it('still finds no problem in the US Map', () => {
    expect(validateMap(usCopy())).toEqual([]);
  });
});
