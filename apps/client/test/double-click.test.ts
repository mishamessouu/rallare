import { expect, it, vi } from 'vitest';
import { dropStrayClick } from '../src/double-click.js';

const button = () => { const self = { isConnected: true, closest: () => self }; return self; };
/** Clicks, and says if the click got through to the page. */
function click(on: ReturnType<typeof button>, at: number, detail = 1): boolean {
  const stopPropagation = vi.fn();
  dropStrayClick({ target: on, timeStamp: at, detail, stopPropagation, preventDefault: () => {} } as unknown as Event);
  return stopPropagation.mock.calls.length === 0;
}

it('drops the second half of a double click when the first half changed the page', () => {
  const [row, claim] = [button(), button()];
  expect(click(row, 1000)).toBe(true);
  row.isConnected = false;
  expect(click(claim, 1160)).toBe(false);
  expect(click(claim, 1900)).toBe(true);
});

it('lets fast clicks on a page that stays, and the keyboard, through', () => {
  const [card, deck, gone] = [button(), button(), button()];
  expect(click(card, 5000)).toBe(true);
  expect(click(deck, 5150)).toBe(true);
  click(gone, 6000);
  gone.isConnected = false;
  expect(click(deck, 6100, 0)).toBe(true);
});
