import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { composer } from '../src/music.js';

/** Stands in for any audio object: every call and every property gives another one. */
function anything(calls: string[]): unknown {
  const self: unknown = new Proxy(function () {}, {
    get: (_, key) => {
      if (key === 'currentTime') return 10;
      if (key === 'sampleRate') return 8000;
      if (key === 'state') return 'running';
      if (key === 'getChannelData') return () => new Float32Array(100);
      if (key === Symbol.toPrimitive) return () => 0;
      calls.push(String(key));
      return self;
    },
    set: () => true,
    apply: () => self,
  });
  return self;
}

function browser({ touched = true, stored = {} as Record<string, string> } = {}) {
  const calls: string[] = [];
  let contexts = 0;
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored[key] ?? null,
    setItem: (key: string, value: string) => { stored[key] = value; },
  });
  vi.stubGlobal('navigator', { userActivation: { hasBeenActive: touched } });
  vi.stubGlobal('document', { hidden: false, addEventListener: () => {} });
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('AudioContext', function () { contexts++; return anything(calls); });
  return { stored, contexts: () => contexts, tones: () => calls.filter((c) => c === 'createOscillator').length };
}
const load = async () => (await import('../src/sound.js')).sound;

beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('sound', () => {
  it('stays quiet and throws nothing where there is no audio', async () => {
    const sound = await load();
    sound.play('ticket');
    sound.setMusic(false);
    sound.setTension(true);
    expect(sound.snapshot()).toEqual({ muted: false, music: false, tension: true });
  });

  it('remembers mute and music, and tells its listeners', async () => {
    const { stored } = browser();
    const sound = await load();
    expect(sound.music).toBe(true);
    const heard = vi.fn();
    const stop = sound.subscribe(heard);
    const before = sound.snapshot();
    expect(sound.snapshot()).toBe(before);
    sound.setMusic(false);
    sound.setMuted(true);
    expect(sound.snapshot()).not.toBe(before);
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    sound.setTension(true);
    expect(heard).toHaveBeenCalledTimes(2);

    vi.resetModules();
    browser({ stored });
    const again = await load();
    expect([again.muted, again.music, again.snapshot().tension]).toEqual([true, false, false]);
  });

  it('waits for the first touch, so no sounds queue up behind it', async () => {
    const page = browser({ touched: false });
    const sound = await load();
    sound.play('turn');
    expect(page.contexts()).toBe(0);
  });

  it('makes no sound when muted', async () => {
    const page = browser({ stored: { 'rallare:muted': '1' } });
    const sound = await load();
    sound.play('win');
    expect(page.contexts()).toBe(0);
  });

  it('answers the first touch before it builds the desk, and then plays what waited', async () => {
    const page = browser({ stored: { 'rallare:music': '0' } });
    const sound = await load();
    sound.play('click');
    expect([page.contexts(), page.tones()]).toEqual([1, 0]);
    vi.runAllTimers();
    expect(page.tones()).toBeGreaterThan(0);
  });

  it('drops the extra sounds when many come at once', async () => {
    const page = browser({ stored: { 'rallare:music': '0' } });
    const sound = await load();
    sound.play('click');
    vi.runAllTimers();
    sound.play('claim');
    const one = page.tones();
    expect(one).toBeGreaterThan(0);
    for (let i = 0; i < 100; i++) sound.play('claim');
    expect(page.tones()).toBe(one);
    for (let i = 0; i < 200; i++) sound.play('wagon', i);
    expect(page.tones()).toBeLessThan(one * 12);
  });
});

describe('music', () => {
  const play = (seed: number, bars: number, tense = false) => {
    const next = composer(seed);
    return Array.from({ length: bars }, () => next(tense));
  };

  it('writes the same music from the same seed', () => {
    expect(play(7, 30)).toEqual(play(7, 30));
    expect(play(7, 30)).not.toEqual(play(8, 30));
  });

  it('does not repeat itself in a whole evening, and stays in its range', () => {
    const bars = play(3, 960);
    expect(bars.reduce((sum, bar) => sum + bar.seconds, 0)).toBeGreaterThan(45 * 60);
    const sections = new Set<string>();
    for (let i = 0; i < bars.length; i += 8) {
      sections.add(bars.slice(i, i + 8).map((b) => b.notes.map((n) => n.voice[0]! + n.pitch).join()).join());
    }
    expect(sections.size).toBe(120);
    for (const { seconds, notes } of bars) {
      expect(notes.length).toBeLessThan(40);
      for (const n of notes) {
        expect(n.at >= 0 && n.at < seconds && n.gain > 0 && n.gain <= 1).toBe(true);
        if (n.voice !== 'chuff') expect(n.pitch >= 36 && n.pitch <= 84).toBe(true);
      }
    }
  });

  it('turns faster and busier in the Final round, from the very next bar', () => {
    const next = composer(5);
    const calm = [next(false), next(false), next(false)];
    const tense = next(true);
    expect(tense.seconds).toBeLessThan(calm[2]!.seconds);
    expect(tense.notes.length).toBeGreaterThan(calm[2]!.notes.length);
  });
});
