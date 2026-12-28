// The random-play test (issue #9): whole seeded Games on the US Map, played
// with random legal Actions, to find rule bugs. Not a Bot. The picks come from
// the small generator below, so a failing Game replays from its number.
//   RANDOM_PLAY_REPORT=1 npx vitest run packages/engine/test/random-play.test.ts
// also prints the Game length in Turns.
import { describe, expect, it } from 'vitest';
import { apply, legalActions, score, setup, view } from '../src/index.js';
import type { Action, GameConfig, GameMap, GameState, PlayerId } from '../src/index.js';
import us from '../../maps/us.json';

declare const process: { env: Record<string, string | undefined> };
declare const console: { log(text: string): void };

const GAMES = 1000;
/** Every listed Action is tried in one Game out of this many; in the others, only the picked one. */
const FULL_CHECK_EVERY = 25;
const map = us as GameMap;
const TRAIN_CARDS = 110;
const seats = ['ann', 'bo', 'cy', 'di'].map(id => ({ id, name: id, color: '#888888' }));

function picker(seed: number) {
  let s = seed >>> 0;
  return (n: number) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return Math.floor((s / 2 ** 32) * n);
  };
}

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);

function checkPieces(state: GameState): void {
  const cards = state.deck.length + state.discard.length + state.market.length + sum(state.players.map(p => sum(Object.values(p.hand))));
  if (cards !== TRAIN_CARDS) throw new Error(`${cards} Train cards`);
  if (state.players.some(p => p.trainPieces < 0 || Object.values(p.hand).some(n => n < 0))) throw new Error('a count below 0');
  const tickets = [...state.ticketPile, ...state.players.flatMap(p => [...p.tickets, ...p.pendingTickets])];
  if (tickets.length !== map.tickets.length || new Set(tickets).size !== tickets.length) throw new Error('a Destination ticket was lost or copied');
}

function play(game: number) {
  const pick = picker(game * 7919);
  const seed = game % 2 ? game : game.toString(16).padStart(32, '9e3779b97f4a7c15');
  const config: GameConfig = { seed, map, seats: seats.slice(0, 2 + (game % 3)) };
  const actions: { player: PlayerId; action: Action }[] = [];
  let state = setup(config);
  let turns = 0;
  let turnsWithNoClaim = 0;
  while (state.phase !== 'ended') {
    if (actions.length > 3000) throw new Error('the Game does not end');
    const able = state.players.filter(p => legalActions(state, p.id).length > 0);
    if (state.phase !== 'choosingTickets' && able.length !== 1) throw new Error(`${able.length} Players can act`);
    const player = able[pick(able.length)]!.id;
    const legal = legalActions(state, player);
    if (game % FULL_CHECK_EVERY === 0) {
      for (const action of legal) if (!apply(state, player, action).ok) throw new Error(`refused ${JSON.stringify(action)}`);
    }
    // Pick the kind of Action first, or the many payments would crowd out the draws.
    const kinds = [...new Set(legal.map(a => a.type))];
    const kind = kinds[pick(kinds.length)]!;
    const options = legal.filter(a => a.type === kind);
    const action = options[pick(options.length)]!;
    if (state.phase !== 'choosingTickets' && state.drawsThisTurn === 0 && kind !== 'keepTickets' && !kinds.includes('claimRoute')) turnsWithNoClaim++;
    const starting = state.phase === 'choosingTickets';
    const result = apply(state, player, action);
    if (!result.ok) throw new Error(`${result.error.code} for ${JSON.stringify(action)}`);
    const passed = result.events.filter(e => e.type === 'turnSkipped').length;
    state = result.state;
    actions.push({ player, action });
    const sameTurn = state.phase !== 'ended' && passed === 0 && state.players[state.current]!.id === player;
    if (!starting && !sameTurn) turns += 1 + passed;
    checkPieces(state);
  }
  return { config, actions, state, turns, turnsWithNoClaim };
}

function checkScores(state: GameState): void {
  const scores = score(state);
  const longest = Math.max(...scores.map(s => s.longestLine));
  for (const s of scores) {
    const p = state.players.find(x => x.id === s.player)!;
    const own = map.routes.filter(r => state.claims[r.id] === s.player);
    const length = sum(own.map(r => r.length));
    const points = (ids: string[]) => sum(ids.map(id => map.tickets.find(t => t.id === id)!.points));
    expect(p.trainPieces + length).toBe(45);
    expect(s.routePoints).toBe(sum(own.map(r => state.rules.routePoints[r.length]!)));
    expect([...s.ticketsCompleted, ...s.ticketsFailed].sort()).toEqual([...p.tickets].sort());
    expect(s.ticketPoints).toBe(points(s.ticketsCompleted) - points(s.ticketsFailed));
    expect(s.longestLine).toBeLessThanOrEqual(length);
    expect(s.longestLineBonus).toBe(longest > 0 && s.longestLine === longest ? 10 : 0);
    expect(s.total).toBe(s.routePoints + s.ticketPoints + s.longestLineBonus);
    const v = view(state, s.player);
    expect(v.longestLines[s.player]).toBe(s.longestLine);
    expect(v.ticketsCompleted).toEqual(s.ticketsCompleted);
  }
  expect(Math.min(...scores.map(s => s.rank))).toBe(1);
  const best = Math.max(...scores.map(s => s.total));
  for (const s of scores) if (s.rank === 1) expect(s.total).toBe(best);
  // Double routes: never both for one Player, and only one of a pair with 2 or 3 Players.
  for (const r of map.routes) {
    const [mine, other] = [state.claims[r.id], r.parallel && state.claims[r.parallel]];
    if (mine && other) expect(mine !== other && state.players.length === 4, r.id).toBe(true);
  }
}

describe('random play', () => {
  it(`plays ${GAMES} seeded Games to the end by the rules, and each Game record replays exactly`, () => {
    const turns: Record<number, number[]> = { 2: [], 3: [], 4: [] };
    let noClaim = 0;
    for (let game = 1; game <= GAMES; game++) {
      try {
        const played = play(game);
        checkScores(played.state);
        let replayed = setup(JSON.parse(JSON.stringify(played.config)) as GameConfig);
        for (const { player, action } of played.actions) {
          const result = apply(replayed, player, action);
          if (!result.ok) throw new Error(`the replay refused ${JSON.stringify(action)}`);
          replayed = result.state;
        }
        if (JSON.stringify(replayed) !== JSON.stringify(played.state)) throw new Error('the replay differs');
        turns[played.state.players.length]!.push(played.turns);
        noClaim += played.turnsWithNoClaim;
      } catch (error) {
        throw new Error(`Game ${game}: ${(error as Error).message}`, { cause: error });
      }
    }
    if (process.env.RANDOM_PLAY_REPORT) {
      for (const [players, list] of Object.entries(turns)) {
        const sorted = list.sort((a, b) => a - b);
        console.log(`${players} Players: median ${sorted[Math.floor(sorted.length / 2)]} Turns (${sorted[0]} to ${sorted.at(-1)}), ${sorted.length} Games`);
      }
      console.log(`Turns with no Route to claim: ${Math.round((100 * noClaim) / sum(Object.values(turns).flat()))}%`);
    }
  }, 60_000);
});
