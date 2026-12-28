import { expect, it } from 'vitest';
import type { Card } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import { sourceOf } from '../src/flights.js';
import { Host } from '../src/local/host.js';
import { LOCAL_SEATS, seatState } from '../src/local/local-room.js';
import type { LogLine, SeatState } from '../src/table-state.js';
import { LOG } from '../src/words.js';

const start = seatState(new Host(US_MAP, LOCAL_SEATS.slice(0, 2), 7), 's0');
const table = (market: Card[], ...log: LogLine[]): SeatState => ({ ...start, log, view: { ...start.view, market } });
const before = table(['blue', 'wild', 'wild', 'red', 'green']);
const reset = { player: null, text: LOG.marketReset(3) };

it('takes the card that the Player drew from its own place, also when the Market is dealt again after it', () => {
  const red = { player: 's1', text: LOG.marketCard('Bea', 'red') };
  expect(sourceOf(before, table(['white', 'black', 'red', 'black', 'blue'], red, reset), 's1')).toBe(3);
  expect(sourceOf(before, table(['blue', 'wild', 'wild', 'red', 'green'], red), 's1')).toBe(3);
});

it('takes a Deck card from the Deck, whatever the Market does', () => {
  const deck = { player: 's1', text: LOG.deckCard('Bea') };
  expect(sourceOf(before, table(['white', 'black', 'red', 'black', 'blue'], deck, reset), 's1')).toBe('deck');
});
