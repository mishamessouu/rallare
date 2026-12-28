// People double-click. The second half of a double click must never do
// something that the person did not choose.

const DOUBLE_CLICK_MS = 400;
let clickedAt = -Infinity;

/** A click handler that ignores the second half of a double click, so nobody spends a draw they did not choose. */
export const once = (act: () => void) => (e: { detail: number; timeStamp: number }) => {
  if (e.detail > 1 && e.timeStamp - clickedAt < DOUBLE_CLICK_MS) return;
  clickedAt = e.timeStamp;
  act();
};

/** What the last click of a pointer hit. */
let last: { at: number; on: Element | null } = { at: -Infinity, on: null };

/**
 * The first click can change the page, so the second one lands on a new button
 * that happens to be in the same place: Claim, or a colour in the Lobby. When
 * what the first click hit is gone, the second one goes nowhere. A click from
 * the keyboard (`detail` 0) is always meant.
 */
export function dropStrayClick(e: Event & { detail?: number }): void {
  const on = e.target as Element;
  if (e.detail && e.timeStamp - last.at < DOUBLE_CLICK_MS && last.on?.isConnected === false) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  last = { at: e.timeStamp, on: e.detail ? on.closest('button, a, label') ?? on : null };
}
if (typeof window !== 'undefined') window.addEventListener('click', dropStrayClick, true);
