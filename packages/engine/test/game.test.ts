// Whole Games from `setup` to `ended`, through the Rules interface only.
// A test-only driver picks random legal Actions. It is not `legalActions`
// (issue #10) and not a Bot: it guesses candidate Actions and keeps the ones
// `apply` accepts.
import { describe, expect, it } from 'vitest';
import { apply, CARD_COLORS, RULES_VERSION, score, setup } from '../src/index.js';
import type { Action, Card, GameConfig, GameState, Hand } from '../src/index.js';
import { tinyMap } from './fixtures.js';

/** A small seeded generator for the driver, so every run plays the same Games. */
function lcg(seed: number) {
  let s = seed >>> 0;
  return (n: number) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s % n;
  };
}

/** Candidate Actions for the Player whose Turn it is. Some may be illegal; `apply` decides. */
function candidates(state: GameState, me: number): Action[] {
  const p = state.players[me]!;
  if (p.pendingTickets.length > 0) {
    return p.pendingTickets.map((_, k) => ({ type: 'keepTickets', ticketIds: p.pendingTickets.slice(0, k + 1) }));
  }
  const draws: Action[] = [{ type: 'drawDeck' }, ...state.market.map((_, index) => ({ type: 'drawMarket', index }) as Action)];
  if (state.drawsThisTurn > 0) return draws;
  const claims: Action[] = [];
  for (const route of state.map.routes) {
    const colours = route.color === 'grey' ? CARD_COLORS : [route.color];
    for (const c of colours) {
      const own = Math.min(p.hand[c], route.length);
      const cards: Partial<Hand> = { [c]: own, wild: route.length - own };
      claims.push({ type: 'claimRoute', routeId: route.id, cards });
    }
  }
  return [...claims, ...draws, { type: 'drawTickets' }];
}

function countCards(state: GameState): Record<Card, number> {
  const counts = Object.fromEntries([...CARD_COLORS, 'wild'].map(c => [c, 0])) as Record<Card, number>;
  for (const card of [...state.deck, ...state.discard, ...state.market]) counts[card]++;
  for (const p of state.players) for (const [card, n] of Object.entries(p.hand)) counts[card as Card] += n;
  return counts;
}

/** Play one Game to its end. Throws if the Game gets stuck or runs too long. */
function playGame(config: GameConfig, driverSeed: number) {
  const rnd = lcg(driverSeed);
  let state = setup(config);
  const cardsAtStart = countCards(state);
  const ticketsAtStart = tinyMap.tickets.map(t => t.id).sort();
  let actions = 0;
  for (; state.phase !== 'ended'; actions++) {
    if (actions > 2000) throw new Error('the Game did not end in 2000 Actions');
    // While Players choose starting tickets, the first Player still choosing acts.
    const me = state.phase === 'choosingTickets' ? state.players.findIndex(p => p.pendingTickets.length > 0) : state.current;
    const who = state.players[me]!.id;
    const legal = candidates(state, me).map(a => ({ a, r: apply(state, who, a) })).filter(x => x.r.ok);
    if (legal.length === 0) throw new Error(`no legal Action for ${who} after ${actions} Actions`);
    // Prefer claims, so Games end in a sensible number of Turns.
    const claims = legal.filter(x => x.a.type === 'claimRoute');
    const pool = claims.length > 0 && rnd(4) > 0 ? claims : legal;
    const pick = pool[rnd(pool.length)]!;
    if (!pick.r.ok) throw new Error('unreachable');
    state = pick.r.state;
    expect(countCards(state)).toEqual(cardsAtStart);
    const tickets = [...state.ticketPile, ...state.players.flatMap(p => [...p.tickets, ...p.pendingTickets])].sort();
    expect(tickets).toEqual(ticketsAtStart);
  }
  return { state, actions };
}

describe('a whole Game', () => {
  const config = (seed: number): GameConfig => ({
    seed,
    map: tinyMap,
    seats: [
      { id: 'ann', name: 'Ann', color: '#aa0000' },
      { id: 'bo', name: 'Bo', color: '#0000aa' },
    ],
    // The tiny Map has 22 slots of Route, so 45 Train pieces would never run low.
    rules: { trainPieces: 8 },
  });

  it('plays from setup to the end with a fixed Seed, and the scores add up', () => {
    const { state, actions } = playGame(config(42), 7);
    expect(state.phase).toBe('ended');
    // This Game ends the normal way: the Final round ran out of Turns.
    expect(state.finalTurnsLeft).toBe(0);
    expect(actions).toBeGreaterThan(20);
    const scores = score(state);
    for (const s of scores) {
      const p = state.players.find(x => x.id === s.player)!;
      const own = state.map.routes.filter(r => state.claims[r.id] === s.player);
      // Route points from the claims, counted again from the route points table.
      expect(s.routePoints).toBe(own.reduce((sum, r) => sum + state.rules.routePoints[r.length]!, 0));
      // Every Train piece is either in the supply or on a Claimed route.
      expect(p.trainPieces + own.reduce((sum, r) => sum + r.length, 0)).toBe(8);
      expect([...s.ticketsCompleted, ...s.ticketsFailed].sort()).toEqual([...p.tickets].sort());
      expect(s.total).toBe(s.routePoints + s.ticketPoints + s.longestLineBonus);
    }
    expect(scores.some(s => s.rank === 1)).toBe(true);
    expect(Math.max(...scores.map(s => s.longestLine)) > 0).toBe(true);
  });

  it('ends every Game for many Seeds without losing a Train card or a Destination ticket', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const { state } = playGame(config(seed), seed * 31);
      expect(state.phase).toBe('ended');
      expect(score(state)).toHaveLength(2);
    }
  });

  it('plays these Games the way rules version 2 plays them', () => {
    // The version boundary. If a rule change moves these numbers, an old Game
    // record replays differently: raise RULES_VERSION in src/rules.ts, say in
    // REPLAYABLE_RULES_VERSIONS which old records still replay, and pin again.
    let actions = 0;
    const endedBy = { inFinalRound: 0, beforeFinalRound: 0 };
    let points = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const game = playGame(config(seed), seed * 31);
      actions += game.actions;
      endedBy[game.state.finalTurnsLeft === null ? 'beforeFinalRound' : 'inFinalRound']++;
      points += score(game.state).reduce((sum, s) => sum + s.total, 0);
    }
    expect({ version: RULES_VERSION, actions, endedBy, points }).toEqual({
      version: 2, actions: 6263, endedBy: { inFinalRound: 72, beforeFinalRound: 28 }, points: 708,
    });
  });
});
