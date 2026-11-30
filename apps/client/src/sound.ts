// Subtle synthesized clay/marimba cues using Web Audio (0 external audio files,
// pillar 2 & pillar 5: "A sound and the browser tab title tell a Player when it
// is their Turn"). Silently no-ops when muted or when audio is unavailable.

const MUTE_KEY = 'rallare:muted';

let ctx: AudioContext | null = null;

function audioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) {
    try { ctx = new Ctor(); } catch { return null; }
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  return ctx;
}

export function loadMuted(): boolean {
  try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; }
}

export function saveMuted(muted: boolean): void {
  try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* ignore */ }
}

function playNotes(notes: readonly { freq: number; delay: number; duration: number; gain: number }[]): void {
  const c = audioContext();
  if (!c) return;
  const base = c.currentTime;
  for (const n of notes) {
    try {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.freq, base + n.delay);
      g.gain.setValueAtTime(0.0001, base + n.delay);
      g.gain.exponentialRampToValueAtTime(n.gain, base + n.delay + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, base + n.delay + n.duration);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(base + n.delay);
      osc.stop(base + n.delay + n.duration + 0.02);
    } catch {
      /* ignore restricted audio contexts */
    }
  }
}

/** Gentle two-note chime when it becomes this Player's Turn. */
export function playTurnChime(muted: boolean): void {
  if (muted) return;
  playNotes([
    { freq: 523.25, delay: 0, duration: 0.22, gain: 0.09 },
    { freq: 659.25, delay: 0.11, duration: 0.32, gain: 0.1 },
  ]);
}

/** Warm three-note triad when a Destination ticket is completed. */
export function playTicketChime(muted: boolean): void {
  if (muted) return;
  playNotes([
    { freq: 523.25, delay: 0, duration: 0.2, gain: 0.09 },
    { freq: 659.25, delay: 0.09, duration: 0.22, gain: 0.09 },
    { freq: 783.99, delay: 0.18, duration: 0.36, gain: 0.11 },
  ]);
}

/** Soft low bell when the Final round begins. */
export function playFinalChime(muted: boolean): void {
  if (muted) return;
  playNotes([
    { freq: 440, delay: 0, duration: 0.35, gain: 0.09 },
    { freq: 587.33, delay: 0.16, duration: 0.42, gain: 0.1 },
  ]);
}
