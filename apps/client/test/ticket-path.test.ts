// The Ticket path: what the Board lights when a Player points at a Destination ticket.
import { describe, expect, it } from 'vitest';
import type { GameMap } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import { ticketPath, wantedRoutes } from '../src/ticket-path.js';

// A - B - C in a line (lengths 2 and 3), and a long way round A - D - C (4 and 4).
const map: GameMap = {
  id: 'test',
  name: 'Test',
  cities: ['A', 'B', 'C', 'D'].map((id) => ({ id, name: id, lon: 0, lat: 0 })),
  routes: [
    { id: 'ab', a: 'A', b: 'B', length: 2, color: 'red' },
    { id: 'bc', a: 'B', b: 'C', length: 3, color: 'blue' },
    { id: 'ad', a: 'A', b: 'D', length: 4, color: 'grey' },
    { id: 'dc', a: 'D', b: 'C', length: 4, color: 'grey' },
  ],
  tickets: [],
};

describe('ticketPath', () => {
  it('takes the shortest way by total Route length', () => {
    const path = ticketPath(map, {}, 'me', 'A', 'C');
    expect(path).toEqual({ kind: 'open', routes: ['ab', 'bc'], needed: ['ab', 'bc'], pieces: 5 });
  });

  it('counts the Routes the Player owns as free', () => {
    const path = ticketPath(map, { ab: 'me' }, 'me', 'A', 'C');
    expect(path).toEqual({ kind: 'open', routes: ['ab', 'bc'], needed: ['bc'], pieces: 3 });
  });

  it('prefers owned Routes even when the way is longer', () => {
    const path = ticketPath(map, { ad: 'me', dc: 'me' }, 'me', 'A', 'C');
    expect(path).toEqual({ kind: 'connected', routes: ['ad', 'dc'], needed: [], pieces: 0 });
  });

  it('goes round a Route another Player owns', () => {
    const path = ticketPath(map, { bc: 'them' }, 'me', 'A', 'C');
    expect(path).toEqual({ kind: 'open', routes: ['ad', 'dc'], needed: ['ad', 'dc'], pieces: 8 });
  });

  it('goes round a Route the Board knows is closed', () => {
    const path = ticketPath(map, {}, 'me', 'A', 'C', new Set(['ab']));
    expect(path).toMatchObject({ kind: 'open', routes: ['ad', 'dc'] });
  });

  it('says so when other Players block every way', () => {
    expect(ticketPath(map, { bc: 'them', dc: 'other' }, 'me', 'A', 'C')).toEqual({ kind: 'blocked' });
  });

  it('finds a way for every Destination ticket of the US Map on an empty board', () => {
    for (const t of US_MAP.tickets) {
      const path = ticketPath(US_MAP, {}, 'me', t.a, t.b);
      expect(path.kind, t.id).toBe('open');
    }
  });
});

describe('wantedRoutes', () => {
  const twin: GameMap = {
    ...map,
    routes: [...map.routes, { id: 'ab2', a: 'B', b: 'A', length: 2, color: 'green' }],
    tickets: [{ id: 'A-C', a: 'A', b: 'C', points: 5 }, { id: 'A-D', a: 'A', b: 'D', points: 4 }],
  };

  it('names what the open tickets still need, with both Routes of a pair', () => {
    expect([...wantedRoutes(twin, {}, 'me', ['A-C'])].sort()).toEqual(['ab', 'ab2', 'bc']);
  });

  it('leaves out what the Player holds and what nobody can claim any more', () => {
    expect([...wantedRoutes(twin, { bc: 'me', ab: 'them' }, 'me', ['A-C'])]).toEqual(['ab2']);
  });

  it('is empty without an open ticket', () => {
    expect(wantedRoutes(twin, {}, 'me', []).size).toBe(0);
  });
});
