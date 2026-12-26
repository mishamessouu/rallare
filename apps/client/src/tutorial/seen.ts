// Remembers in this browser that somebody finished or left the tutorial, so
// other pages can stop offering it first. Kept apart from the tutorial itself,
// which is a big download.
const KEY = 'rallare.tutorialSeen';

export function tutorialSeen(): boolean {
  try { return localStorage.getItem(KEY) !== null; } catch { return false; }
}

export function markTutorialSeen(): void {
  try { localStorage.setItem(KEY, '1'); } catch { /* private browsing: nothing to remember */ }
}
