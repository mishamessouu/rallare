// The cards the table proposes for a Claim, best first. A local Game and an
// online one build them with the same code (src/room.ts).
import { describe, expect, it } from 'vitest';
import { CARD_COLORS, type Hand } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import { Host } from '../src/local/host.js';
import { LOCAL_SEATS, seatState } from '../src/local/local-room.js';

/** What the Player whose Turn it is may do with exactly these Train cards. */
function legalWith(cards: Partial<Hand>) {
  const host = new Host(US_MAP, LOCAL_SEATS.slice(0, 3), 7);
  for (const { id } of host.state.players) host.act(id, { type: 'keepTickets', ticketIds: host.view(id).me.pendingTickets });
  const me = host.state.players[host.state.current]!.id;
  const hand = { wild: 0, ...Object.fromEntries(CARD_COLORS.map((c) => [c, 0])), ...cards } as Hand;
  host.state = { ...host.state, players: host.state.players.map((p) => (p.id === me ? { ...p, hand } : p)) };
  return seatState(host, me).legal!;
}

describe('the payments the table proposes', () => {
  it('use no Wild cards when the colour is enough', () => {
    const red = US_MAP.routes.find((r) => r.id === 'r12')!; // 3 red
    expect(legalWith({ red: 3, wild: 2 }).payments[red.id]!.map((p) => p.cards))
      .toEqual([{ red: 3 }, { red: 2, wild: 1 }, { red: 1, wild: 2 }]);
  });

  it('take the colour held least for a Grey route, so bigger sets stay in hand', () => {
    expect(legalWith({ blue: 5, green: 2, wild: 1 }).payments['r19']![0]!.cards).toEqual({ green: 2 }); // 2 grey
  });

  it('say why a Route cannot be claimed', () => {
    const legal = legalWith({ red: 1, wild: 1 });
    expect(legal.payments['r12']).toBeUndefined();
    expect(legal.why['r12']).toBe('wrongCardCount');
  });
});
