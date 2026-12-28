/** Runs `work` once the browser has nothing better to do, so a click gets its answer first. */
export function inIdle(work: () => void): void {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(work, { timeout: 1000 });
  else setTimeout(work, 60);
}
