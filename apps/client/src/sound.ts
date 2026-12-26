// Every sound of the game, made in the browser with Web Audio: no audio files.
// Screens name what happened (`sound.play('claim')`), never how it sounds.

export type SoundName =
  | 'click' | 'error' | 'join' | 'start'
  | 'card' | 'deck' | 'wild'
  | 'claim' | 'wagon' | 'points' | 'whistle'
  | 'turn' | 'ticket' | 'final'
  | 'reveal' | 'fail' | 'win';

const MUTE_KEY = 'rallare:muted';
const listeners = new Set<() => void>();
let muted = load();
let ctx: AudioContext | null = null;

function load(): boolean {
  try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; }
}

const NOTES: Partial<Record<SoundName, number[]>> = {
  turn: [523.25, 659.25],
  ticket: [523.25, 659.25, 783.99],
  final: [440, 587.33],
};

export const sound = {
  get muted(): boolean { return muted; },
  setMuted(next: boolean): void {
    muted = next;
    try { localStorage.setItem(MUTE_KEY, next ? '1' : '0'); } catch { /* no storage: this page only */ }
    for (const listener of listeners) listener();
  },
  /** For useSyncExternalStore. */
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Plays a sound now, or after `delay` milliseconds. Does nothing when muted or without audio. */
  play(name: SoundName, delay = 0): void {
    const notes = NOTES[name];
    if (muted || !notes || typeof AudioContext === 'undefined') return;
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    notes.forEach((frequency, i) => {
      const at = ctx!.currentTime + delay / 1000 + i * 0.1;
      const tone = ctx!.createOscillator();
      const gain = ctx!.createGain();
      tone.type = 'triangle';
      tone.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.1, at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.34);
      tone.connect(gain).connect(ctx!.destination);
      tone.start(at);
      tone.stop(at + 0.36);
    });
  },
};
