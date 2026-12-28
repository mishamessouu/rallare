// A Game record replays to the same Game (pillar 1). The Game record is the
// full GameConfig, the rules version, and every accepted Action in order with
// the Player who took it.
import { describe, expect, it } from 'vitest';
import { apply, REPLAYABLE_RULES_VERSIONS, RULES_VERSION, setup } from '../src/index.js';
import type { Action, GameConfig, GameState, PlayerId } from '../src/index.js';
import { tinyMap } from './fixtures.js';

interface GameRecord {
  config: GameConfig;
  rulesVersion: number;
  actions: { player: PlayerId; action: Action }[];
}

function replay(record: GameRecord): GameState {
  if (!REPLAYABLE_RULES_VERSIONS.includes(record.rulesVersion)) {
    throw new Error(`this engine replays rules versions ${REPLAYABLE_RULES_VERSIONS.join(', ')}, not ${record.rulesVersion}`);
  }
  let state = setup(record.config);
  for (const { player, action } of record.actions) {
    const result = apply(state, player, action);
    if (!result.ok) throw new Error(`the Game record has an illegal Action: ${result.error.code}`);
    state = result.state;
  }
  return state;
}

/** Play a Game live and write its Game record as it goes, the way the Room server would. */
function playLive(config: GameConfig, script: (state: GameState) => { player: PlayerId; action: Action } | null) {
  const record: GameRecord = { config, rulesVersion: RULES_VERSION, actions: [] };
  let state = setup(config);
  for (let next = script(state); next; next = script(state)) {
    const result = apply(state, next.player, next.action);
    if (!result.ok) throw new Error(`illegal Action in the script: ${result.error.code}`);
    state = result.state;
    record.actions.push(next);
  }
  return { record, state };
}

describe('Game record replay', () => {
  // Non-default rule overrides, so a replay that dropped them would differ.
  const config: GameConfig = {
    seed: 2024,
    map: tinyMap,
    seats: [
      { id: 'ann', name: 'Ann', color: '#aa0000' },
      { id: 'bo', name: 'Bo', color: '#0000aa' },
    ],
    rules: { trainPieces: 20, startingTickets: { draw: 2, keepAtLeast: 1 }, ticketDraw: { draw: 2, keepAtLeast: 1 } },
  };

  /** The second Player keeps starting tickets first, then two Turns of ticket draws. */
  const script = (state: GameState) => {
    const [ann, bo] = state.players as [GameState['players'][0], GameState['players'][0]];
    const keepFirst = (p: typeof ann) => ({ player: p.id, action: { type: 'keepTickets', ticketIds: [p.pendingTickets[0]!] } as Action });
    if (state.phase === 'choosingTickets') return bo.pendingTickets.length > 0 ? keepFirst(bo) : keepFirst(ann);
    const turnsPlayed = state.players.reduce((n, p) => n + p.tickets.length, 0) - 2;
    if (turnsPlayed >= 2) return null;
    const me = state.players[state.current]!;
    return me.pendingTickets.length > 0 ? keepFirst(me) : { player: me.id, action: { type: 'drawTickets' } as Action };
  };

  it('replays to the same Game state, rule overrides and Player order included', () => {
    const { record, state } = playLive(config, script);
    expect(record.actions[0]!.player).toBe('bo');
    expect(record.actions[1]!.player).toBe('ann');
    expect(state.rules.trainPieces).toBe(20);
    expect(state.phase).toBe('playing');
    expect(replay(JSON.parse(JSON.stringify(record)) as GameRecord)).toEqual(state);
  });

  it('needs the Player of each entry: the order of starting choices changes the Game', () => {
    const { record } = playLive(config, script);
    const asPlayed = { ...record, actions: record.actions.slice(0, 2) };
    const swapped = { ...record, actions: [record.actions[1]!, record.actions[0]!] };
    expect(replay(swapped).ticketPile).not.toEqual(replay(asPlayed).ticketPile);
  });

  describe('rules versions', () => {
    it('writes rules version 2, the version with the "Nothing you can do" rule, into every new Game', () => {
      expect(RULES_VERSION).toBe(2);
      expect(setup(config).rulesVersion).toBe(2);
      expect(playLive(config, script).record.rulesVersion).toBe(2);
    });

    it('still replays a Game record of rules version 1', () => {
      // Version 1 had no "Nothing you can do" rule. Every Action it accepted, version 2 accepts too.
      const { record, state } = playLive(config, script);
      expect(REPLAYABLE_RULES_VERSIONS).toEqual([1, 2]);
      expect(replay({ ...record, rulesVersion: 1 })).toEqual(state);
    });

    it('refuses a Game record of a rules version it does not know, with a clear error', () => {
      const { record } = playLive(config, script);
      for (const version of [0, 3]) {
        expect(() => replay({ ...record, rulesVersion: version })).toThrow(`not ${version}`);
      }
    });
  });
});
