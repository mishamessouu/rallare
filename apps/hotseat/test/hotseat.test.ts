// The table's own logic, through its modules: the cards the Board proposes
// for a Claim, and when the Host says a Turn is over.
import { describe, expect, it } from 'vitest';
import { CARD_COLORS, type GameMap, type GameState, type Hand } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import { renderBoard } from '../src/board.js';
import { Host } from '../../client/src/local/host.js';
import { bestTry, paymentOptions } from '../../client/src/local/payment.js';

const SEATS = [
  { id: 'p1', name: 'Ada', color: '#0f9d9a' },
  { id: 'p2', name: 'Ben', color: '#e0569b' },
  { id: 'p3', name: 'Cy', color: '#8b5a2b' },
];

/** A Host past the starting tickets: every Player kept all three. */
function playing(seed = 7): Host {
  const host = new Host(US_MAP, SEATS, seed);
  for (const seat of SEATS) {
    const result = host.act(seat.id, { type: 'keepTickets', ticketIds: host.view(seat.id).me.pendingTickets });
    expect(result.ok).toBe(true);
  }
  expect(host.state.phase).toBe('playing');
  return host;
}

/** The current Player's id, with this hand. Test setup only. */
function withHand(host: Host, cards: Partial<Hand>): string {
  const hand = { wild: 0, ...Object.fromEntries(CARD_COLORS.map((c) => [c, 0])), ...cards } as Hand;
  const state: GameState = host.state;
  const current = state.players[state.current]!;
  host.state = { ...state, players: state.players.map((p) => (p.id === current.id ? { ...p, hand } : p)) };
  return current.id;
}

const route = (id: string) => US_MAP.routes.find((r) => r.id === id)!;

describe('paymentOptions', () => {
  it('proposes no Wild cards when the colour is enough, and lists the other legal payments', () => {
    const host = playing();
    const me = withHand(host, { red: 3, wild: 2 });
    const options = paymentOptions(host.state, me, route('r12')); // San Diego to Phoenix, 3 red
    expect(options.map((o) => o.cards)).toEqual([{ red: 3 }, { red: 2, wild: 1 }, { red: 1, wild: 2 }]);
  });

  it('picks the colour held least for a Grey route, so bigger sets stay in hand', () => {
    const host = playing();
    const me = withHand(host, { blue: 5, green: 2, wild: 1 });
    const options = paymentOptions(host.state, me, route('r19')); // Las Vegas to Phoenix, 2 grey
    expect(options[0]!.cards).toEqual({ green: 2 });
    expect(options.map((o) => o.cards)).toContainEqual({ blue: 2 });
    expect(options.map((o) => o.cards)).toContainEqual({ blue: 1, wild: 1 });
  });

  it('offers only Wild cards when the hand has nothing else', () => {
    const host = playing();
    const me = withHand(host, { wild: 2 });
    expect(paymentOptions(host.state, me, route('r19')).map((o) => o.cards)).toEqual([{ wild: 2 }]);
  });

  it('lights nothing for a Player whose Turn it is not', () => {
    const host = playing();
    withHand(host, { red: 6, wild: 6 });
    const other = host.state.players.find((_, i) => i !== host.state.current)!;
    expect(paymentOptions(host.state, other.id, route('r12'))).toEqual([]);
  });

  it('gives a payment that lets apply explain why a Claim fails', () => {
    const host = playing();
    const me = withHand(host, { red: 1, wild: 1 });
    expect(host.check(me, { type: 'claimRoute', routeId: 'r12', cards: bestTry(host.state, me, route('r12')) })?.code)
      .toBe('wrongCardCount');
  });
});

describe('Host', () => {
  it('keeps the Turn after the first Train card and ends it after the second', () => {
    const host = playing();
    const me = host.view(host.state.players[0]!.id).currentPlayer;
    const first = host.act(me, { type: 'drawDeck' });
    expect(first.ok && first.turnOver).toBe(false);
    const second = host.act(me, { type: 'drawDeck' });
    expect(second.ok && second.turnOver).toBe(true);
    const line = `${host.name(me)} drew a card from the Deck.`;
    expect(host.log.map((l) => l.text).slice(-2)).toEqual([line, line]);
  });

  it('ends the Turn of the last Player to keep starting tickets, even when the first Turn is theirs', () => {
    const host = new Host(US_MAP, SEATS, 7);
    const first = host.view('p1').currentPlayer;
    const order = [...SEATS.map((s) => s.id).filter((id) => id !== first), first];
    for (const id of order) {
      const result = host.act(id, { type: 'keepTickets', ticketIds: host.view(id).me.pendingTickets });
      expect(result.ok && result.turnOver).toBe(true);
    }
  });

  it('changes nothing on an illegal Action', () => {
    const host = playing();
    const before = host.state;
    const other = host.state.players.find((_, i) => i !== host.state.current)!;
    const result = host.act(other.id, { type: 'drawDeck' });
    expect(result.ok).toBe(false);
    expect(host.state).toBe(before);
  });

  describe('Turns played', () => {
    it('counts no Turn for the starting ticket choices, the last one included', () => {
      const host = playing();
      expect(host.turns).toBe(0);
      const me = host.view('p1').currentPlayer;
      host.act(me, { type: 'drawDeck' });
      expect(host.turns).toBe(0);
      host.act(me, { type: 'drawDeck' });
      expect(host.turns).toBe(1);
    });

    it('counts a skipped Turn as a Turn', () => {
      // A bare table: one red card in the Market, nothing else to draw. Only the current Player holds cards.
      const host = playing();
      const me = withHand(host, { red: 2 });
      host.state = {
        ...host.state, deck: [], discard: [], market: ['red'], ticketPile: [],
        players: host.state.players.map((p) => (p.id === me ? p : { ...p, hand: { ...p.hand, ...Object.fromEntries(CARD_COLORS.map((c) => [c, 0])), wild: 0 } })),
      };
      const result = host.act(me, { type: 'drawMarket', index: 0 });
      const skipped = result.ok ? result.events.filter((e) => e.type === 'turnSkipped').length : 0;
      expect(skipped).toBe(2);
      // The Player's own Turn, and the two Turns of the Players who could not act.
      expect(host.turns).toBe(3);
    });
  });
});

describe('the Board on other Maps', () => {
  const draw = (map: GameMap) => renderBoard({
    map, claims: {}, owners: {}, lit: new Set(), dimUnlit: false, selected: null, tickets: [], ticketColor: '#000',
  });
  /** The middle of the click target of a Route. */
  const target = (svg: string, id: string) => {
    const found = new RegExp(`<line x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)" class="hit[^"]*" data-route="${id}"`).exec(svg);
    if (!found) throw new Error(`no click target for ${id}`);
    const [x1, y1, x2, y2] = found.slice(1).map(Number) as [number, number, number, number];
    return { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
  };

  it('gives the two Routes of a Double route separate click targets when they name their Cities in opposite order', () => {
    const svg = draw({
      id: 'pair', name: 'Pair', tickets: [],
      cities: [{ id: 'a', name: 'A', lon: 0, lat: 0 }, { id: 'b', name: 'B', lon: 2, lat: 1 }],
      routes: [
        { id: 'r1', a: 'a', b: 'b', length: 2, color: 'red', parallel: 'r2' },
        { id: 'r2', a: 'b', b: 'a', length: 2, color: 'blue', parallel: 'r1' },
      ],
    });
    const one = target(svg, 'r1');
    const two = target(svg, 'r2');
    expect(Math.hypot(one.x - two.x, one.y - two.y)).toBeCloseTo(11, 0);
  });

  it('draws a Map whose Cities share one longitude with a finite viewBox and every City apart', () => {
    const svg = draw({
      id: 'ns', name: 'North to south', tickets: [],
      cities: [{ id: 'a', name: 'A', lon: 1, lat: 1 }, { id: 'b', name: 'B', lon: 1, lat: 2 }],
      routes: [{ id: 'r1', a: 'a', b: 'b', length: 1, color: 'red' }],
    });
    const [, , width, height] = /viewBox="([^"]+)"/.exec(svg)![1]!.split(' ').map(Number) as number[];
    expect(Number.isFinite(width) && Number.isFinite(height)).toBe(true);
    expect(svg).not.toMatch(/NaN|Infinity/);
    const dots = [...svg.matchAll(/<circle cx="([^"]+)" cy="([^"]+)" r="6" class="city"/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
    expect(dots).toHaveLength(2);
    for (const d of dots) expect(d.x >= 0 && d.x <= width! && d.y >= 0 && d.y <= height!).toBe(true);
    expect(Math.hypot(dots[0]!.x - dots[1]!.x, dots[0]!.y - dots[1]!.y)).toBeGreaterThan(50);
  });
});
