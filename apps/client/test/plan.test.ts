// Which Routes the table lets a Player plan while they wait, from public facts only.
import { describe, expect, it } from 'vitest';
import { US_MAP } from '@rallare/maps';
import { Host } from '../src/local/host.js';
import { fastForward, LOCAL_SEATS, seatState } from '../src/local/local-room.js';
import { claimsAgain, whyNever } from '../src/mode.js';
import type { SeatState } from '../src/table-state.js';

const pair = US_MAP.routes.find((r) => r.parallel)!;
const long = US_MAP.routes.find((r) => r.length === 6)!;

function table(players: number, view: Partial<SeatState['view']> = {}): SeatState {
  const host = new Host(US_MAP, LOCAL_SEATS.slice(0, players), 7);
  fastForward(host, 1);
  const s = seatState(host, 's0');
  return { ...s, legal: null, secondDraw: false, view: { ...s.view, claims: {}, ...view } };
}

describe('a Route to plan', () => {
  it('is closed when somebody holds its twin, as the Rules say', () => {
    expect(whyNever(table(3), pair)).toBeNull();
    expect(whyNever(table(3, { claims: { [pair.parallel!]: 's1' } }), pair)).toBe('doubleRouteClosed');
    expect(whyNever(table(4, { claims: { [pair.parallel!]: 's1' } }), pair)).toBeNull();
    expect(whyNever(table(4, { claims: { [pair.parallel!]: 's0' } }), pair)).toBe('doubleRouteOwned');
  });

  it('is no longer than the Train pieces left', () => {
    const s = table(3);
    expect(whyNever(s, long)).toBeNull();
    expect(whyNever({ ...s, view: { ...s.view, me: { ...s.view.me, trainPieces: 5 } } }, long)).toBe('notEnoughTrainPieces');
  });

  it('gives the same reasons as the Rules, all through a Game', () => {
    for (const players of [2, 3, 4]) {
      const host = new Host(US_MAP, LOCAL_SEATS.slice(0, players), 7);
      let compared = 0;
      for (let turns = 4; turns < 200 && host.state.phase !== 'ended'; turns += 4) {
        fastForward(host, turns);
        const s = seatState(host, 's0');
        if (!s.legal || s.secondDraw) continue;
        for (const r of US_MAP.routes) {
          if (s.view.claims[r.id]) continue;
          const why = s.legal.why[r.id];
          const never = why === 'doubleRouteClosed' || why === 'doubleRouteOwned' || why === 'notEnoughTrainPieces' ? why : null;
          expect(whyNever(s, r), `${r.id} with ${players} Players`).toBe(never);
          compared++;
        }
      }
      expect(compared).toBeGreaterThan(0);
    }
  });

  it('needs another Turn', () => {
    const final = { phase: 'finalRound' as const, currentPlayer: 's1' };
    expect(claimsAgain(table(3))).toBe(true);
    expect(claimsAgain(table(3, { ...final, finalTurnsLeft: 3 }))).toBe(true);
    expect(claimsAgain(table(3, { ...final, finalTurnsLeft: 2 }))).toBe(false);
    const mine = table(3, { ...final, currentPlayer: 's0', finalTurnsLeft: 3 });
    expect(claimsAgain(mine)).toBe(true);
    expect(claimsAgain({ ...mine, secondDraw: true })).toBe(false);
  });
});
