// Every sound of the game, made in the browser with Web Audio: no audio files.
// Screens name what happened (`sound.play('claim')`), never how it sounds.
import { inIdle } from './idle.js';
import { composer, type Note } from './music.js';

export type SoundName =
  | 'click' | 'error' | 'join' | 'start'
  | 'card' | 'deck' | 'wild'
  | 'claim' | 'wagon' | 'points' | 'whistle'
  | 'turn' | 'ticket' | 'final'
  | 'reveal' | 'fail' | 'win';

export interface SoundState {
  readonly muted: boolean;
  /** Whether the player wants background music. `muted` silences it too. */
  readonly music: boolean;
  /** The Final round: the music leans forward. */
  readonly tension: boolean;
}

// ---- The instruments ------------------------------------------------------

interface Shape {
  gain: number;
  /** Seconds. */
  attack?: number;
  hold?: number;
  decay: number;
  /** Where the pitch (or the noise filter) glides to. */
  to?: number;
  /** Further away: more of the room. */
  far?: boolean;
}
interface ToneShape extends Shape { type?: OscillatorType; cut?: number; vibrato?: number }
interface NoiseShape extends Shape { q?: number; filter?: BiquadFilterType }

// What a struck thing is made of: [times the pitch, loudness, seconds].
type Partials = readonly (readonly [number, number, number])[];
const WOOD: Partials = [[1, 1, 0.13], [2.3, 0.45, 0.07], [3.9, 0.2, 0.04]];
const CLAY: Partials = [[1, 1, 0.09], [2.71, 0.6, 0.06], [4.3, 0.3, 0.035]];
const MARIMBA: Partials = [[1, 1, 0.42], [3.93, 0.22, 0.12], [9.2, 0.06, 0.04]];
const CHIME: Partials = [[1, 1, 1.5], [2, 0.16, 0.9], [4, 0.12, 0.35]];
const BELL: Partials = [[1, 1, 1.7], [2, 0.5, 1.1], [2.76, 0.3, 0.7], [5.4, 0.1, 0.3]];
const STATION_BELL: Partials = [
  [0.5, 0.6, 3.2], [1, 0.8, 2.6], [1.19, 0.5, 2.1], [1.5, 0.3, 1.6], [2, 0.55, 1.5], [2.67, 0.2, 0.9], [4.1, 0.12, 0.5],
];

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
/** Climbs a five-note scale, so any run of notes sounds good together. */
const climb = (step: number) => [0, 2, 4, 7, 9][step % 5]! + 12 * Math.floor(step / 5);
const near = (value: number, spread: number) => value * (1 + (Math.random() - 0.5) * spread);

const MUSIC_LEVEL = 0.12;
/** The music plucks one string for every four pitches, from the lowest note of the bass to the top of the tune (music.ts). */
const STRING_STEP = 4;
const STRINGS = { low: 36, high: 84 };
/** The moments: never dropped, and the music steps back for them. */
const MOMENTS: readonly SoundName[] = ['ticket', 'win', 'final', 'start'];

/** Noise that dies away and gets darker: a small wooden room. */
function roomNoise(rate: number): Float32Array<ArrayBuffer> {
  const data = new Float32Array(Math.ceil(0.6 * rate));
  let soft = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / data.length;
    soft += (Math.random() * 2 - 1 - soft) * (0.5 - 0.23 * t);
    data[i] = soft * (1 - t) * Math.exp(-2.7 * t);
  }
  return data;
}
const hissNoise = (rate: number) => new Float32Array(2 * rate).map(() => Math.random() * 2 - 1);

/** The mixing desk for one audio context, live or offline. */
export function desk(ctx: BaseAudioContext, noises = { room: roomNoise(ctx.sampleRate), hiss: hissNoise(ctx.sampleRate) }) {
  const rate = ctx.sampleRate;
  const gainTo = (to: AudioNode, value: number) => {
    const node = ctx.createGain();
    node.gain.value = value;
    node.connect(to);
    return node;
  };
  const buffer = (data: Float32Array<ArrayBuffer>) => {
    const made = ctx.createBuffer(1, data.length, rate);
    made.copyToChannel(data, 0);
    return made;
  };

  const out = gainTo(ctx.destination, 1);
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -14;
  glue.knee.value = 12;
  glue.ratio.value = 5;
  glue.attack.value = 0.004;
  glue.release.value = 0.18;
  // Whatever the compressor misses bends softly here instead of clipping.
  const bend = ctx.createWaveShaper();
  bend.curve = Float32Array.from({ length: 1025 }, (_, i) => {
    const x = i / 512 - 1;
    const over = Math.max(0, Math.abs(x) - 0.6);
    return Math.sign(x) * (Math.min(Math.abs(x), 0.6) + 0.3 * Math.tanh(over / 0.3));
  });
  glue.connect(bend).connect(out);

  // The room is short and in one channel, because it works all the time while the music plays,
  // and was the most costly thing at an idle table.
  const room = ctx.createConvolver();
  room.buffer = buffer(noises.room);
  room.connect(glue);
  const close = gainTo(glue, 1);
  close.connect(gainTo(room, 0.18));
  const far = gainTo(glue, 1);
  far.connect(gainTo(room, 0.68));
  const duck = gainTo(far, 1);

  const hiss = buffer(noises.hiss);

  let end = 0; // when the sound being built is over

  /** Shapes a source's loudness and plays it. */
  function voice(source: AudioScheduledSourceNode, from: AudioNode, at: number, s: Shape, to?: AudioNode): number {
    const { attack = 0.002, hold = 0, decay, gain } = s;
    const env = gainTo(to ?? (s.far ? far : close), 0);
    const stop = at + attack + hold + decay;
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(gain, at + attack);
    env.gain.setValueAtTime(gain, at + attack + hold);
    env.gain.exponentialRampToValueAtTime(gain / 1000, stop);
    from.connect(env);
    source.start(at);
    source.stop(stop + 0.01);
    end = Math.max(end, stop);
    return stop;
  }

  function tone(at: number, pitch: number, s: ToneShape, to?: AudioNode): void {
    const osc = ctx.createOscillator();
    osc.type = s.type ?? 'sine';
    let last: AudioNode = osc;
    if (s.cut) {
      // Opens like a mouth, then closes: brass, whistle, felt.
      const lid = ctx.createBiquadFilter();
      lid.frequency.setValueAtTime(s.cut * 0.4, at);
      lid.frequency.linearRampToValueAtTime(s.cut, at + (s.attack ?? 0) + 0.05);
      lid.frequency.linearRampToValueAtTime(s.cut * 0.5, at + (s.attack ?? 0) + 0.05 + (s.hold ?? 0) + s.decay);
      last = osc.connect(lid);
    }
    const stop = voice(osc, last, at, s, to);
    osc.frequency.setValueAtTime(pitch, at);
    if (s.to) osc.frequency.exponentialRampToValueAtTime(s.to, stop);
    if (s.vibrato) {
      const wobble = ctx.createOscillator();
      wobble.frequency.value = 5.5;
      wobble.connect(gainTo(osc.frequency as unknown as AudioNode, pitch * s.vibrato));
      wobble.start(at);
      wobble.stop(stop);
    }
  }

  function noise(at: number, pitch: number, s: NoiseShape, to?: AudioNode): void {
    const source = ctx.createBufferSource();
    source.buffer = hiss;
    source.loop = true;
    source.loopStart = Math.random();
    const filter = ctx.createBiquadFilter();
    filter.type = s.filter ?? 'bandpass';
    filter.Q.value = s.q ?? 0.8;
    filter.frequency.setValueAtTime(pitch, at);
    const stop = voice(source, source.connect(filter), at, s, to);
    if (s.to) filter.frequency.exponentialRampToValueAtTime(s.to, stop);
  }

  function hit(at: number, pitch: number, of: Partials, gain: number, isFar = false): void {
    for (const [ratio, loud, decay] of of) tone(at, pitch * ratio, { gain: gain * loud, decay, far: isFar });
  }

  function brass(at: number, midi: number, hold: number, gain: number, to = midi): void {
    for (const detune of [0.997, 1.003]) {
      tone(at, hz(midi) * detune, {
        type: 'sawtooth', cut: 1700, attack: 0.035, hold, decay: 0.16, gain: gain / 2, far: true, to: hz(to) * detune,
      });
    }
  }

  /** One pull of the cord: a chord of pipes with breath around it. */
  function toot(at: number, hold: number, gain: number): void {
    for (const [midi, loud] of [[72, 1], [76, 0.8], [79, 0.35]] as const) {
      const s = { type: 'triangle', cut: 1500, attack: 0.05, decay: 0.2, far: true, gain: gain * loud } as const;
      tone(at, hz(midi) * 0.955, { ...s, hold: 0, decay: 0.1, gain: s.gain * 0.6, to: hz(midi) });
      tone(at + 0.03, hz(midi), { ...s, hold, vibrato: 0.004, to: hz(midi) * 0.985 });
    }
    noise(at, 1300, { attack: 0.02, hold, decay: 0.24, gain: gain * 0.8, q: 1.2, far: true });
  }

  function chuff(at: number, gain: number): void {
    noise(at, 750, { attack: 0.015, decay: 0.28, gain, q: 0.6, to: 320, far: true });
    noise(at, 110, { attack: 0.01, decay: 0.12, gain: gain * 1.4, filter: 'lowpass' });
  }

  const flick = (at: number, gain: number) => {
    noise(at, near(2600, 0.3), { attack: 0.004, decay: 0.07, gain, q: 0.9, to: 5200 });
    noise(at + 0.022, 1500, { decay: 0.035, gain: gain * 0.9, q: 1.4 });
    tone(at + 0.02, near(210, 0.1), { decay: 0.05, gain: gain * 0.35, to: 140 });
  };
  const sparkle = (at: number, gain: number) =>
    [84, 88, 91, 96].forEach((midi, i) => tone(at + i * 0.055, hz(midi), { gain: gain * (1 - i * 0.17), decay: 0.5, far: true }));

  /** `step` counts up when the same sound comes again soon, as along one train. */
  const sounds: Record<SoundName, (at: number, step: number) => void> = {
    click: (at) => { hit(at, near(880, 0.05), CLAY, 0.14); },
    error: (at) => {
      for (const [wait, pitch] of [[0, 165], [0.11, 139]] as const) {
        hit(at + wait, pitch, WOOD, 0.34);
        noise(at + wait, 420, { decay: 0.05, gain: 0.3, filter: 'lowpass' });
      }
    },
    join: (at) => {
      hit(at, 330, WOOD, 0.2);
      hit(at + 0.07, hz(69), MARIMBA, 0.19, true);
      hit(at + 0.2, hz(74), MARIMBA, 0.2, true);
    },
    start: (at) => {
      toot(at, 0.1, 0.075);
      toot(at + 0.34, 0.6, 0.08);
      let when = at + 1.35;
      for (let i = 0; i < 15; i++) {
        chuff(when, (i % 4 === 0 ? 0.5 : 0.34) * Math.min(1, (15 - i) / 7));
        when += 0.13 + 0.3 * 0.8 ** i;
      }
    },
    card: (at) => { flick(at, 0.5); },
    deck: (at) => {
      noise(at, 1100, { attack: 0.11, decay: 0.09, gain: 0.26, q: 0.8, to: 3600 });
      flick(at + 0.16, 0.34);
    },
    wild: (at) => { flick(at, 0.42); sparkle(at + 0.06, 0.09); },
    claim: (at) => {
      tone(at, 170, { gain: 0.6, decay: 0.28, to: 58 });
      hit(at, 290, WOOD, 0.34);
      noise(at, 1500, { decay: 0.05, gain: 0.4, filter: 'lowpass' });
      hit(at + 0.13, 520, WOOD, 0.05);
    },
    wagon: (at, step) => {
      const up = 2 ** (climb(Math.min(step, 8)) / 12);
      hit(at, near(392 * up, 0.015), CLAY, 0.24);
      hit(at, near(196 * up, 0.015), WOOD, 0.26);
      noise(at, 2200, { decay: 0.02, gain: 0.14 });
    },
    points: (at, step) => {
      const base = 72 + climb(Math.min(step, 9));
      hit(at, hz(base), MARIMBA, 0.15, true);
      hit(at + 0.075, hz(base + 7), MARIMBA, 0.18, true);
      tone(at + 0.075, hz(base + 19), { gain: 0.035, decay: 0.3, far: true });
    },
    whistle: (at) => { toot(at, 0.08, 0.07); toot(at + 0.27, 0.42, 0.075); },
    turn: (at) => {
      hit(at, hz(67), CHIME, 0.12, true);
      hit(at + 0.19, hz(72), CHIME, 0.135, true);
      tone(at + 0.19, hz(48), { attack: 0.03, gain: 0.06, decay: 0.9, far: true });
    },
    ticket: (at) => {
      [67, 72, 76, 79].forEach((midi, i) => {
        hit(at + i * 0.11, hz(midi), MARIMBA, 0.27, true);
        tone(at + i * 0.11, hz(midi), { type: 'triangle', gain: 0.07, decay: 0.4, far: true });
      });
      for (const midi of [60, 72, 76]) hit(at + 0.5, hz(midi), CHIME, 0.12, true);
      hit(at + 0.5, hz(84), BELL, 0.16, true);
      sparkle(at + 0.62, 0.05);
    },
    final: (at) => {
      noise(at, 70, { attack: 0.7, hold: 0.6, decay: 1.7, gain: 0.6, filter: 'lowpass', to: 110 });
      for (const wait of [0, 0.85]) {
        hit(at + wait, hz(57), STATION_BELL, 0.17, true);
        tone(at + wait, 98, { gain: 0.4, decay: 0.8, to: 55 });
      }
    },
    reveal: (at, step) => {
      const up = 2 ** (Math.min(step, 14) / 12);
      tone(at, 190 * up, { gain: 0.4, decay: 0.14, to: 130 * up });
      hit(at, 620 * up, WOOD, 0.13);
      noise(at, 3200, { decay: 0.03, gain: 0.13 });
    },
    fail: (at) => { brass(at, 58, 0.12, 0.15, 57); brass(at + 0.32, 55, 0.42, 0.16, 51); },
    win: (at) => {
      const tune = [[0, 67, 0.05], [0.15, 67, 0.05], [0.3, 72, 0.2], [0.6, 76, 0.05], [0.75, 72, 0.05], [0.9, 79, 0.9]] as const;
      for (const [wait, midi, hold] of tune) {
        brass(at + wait, midi, hold, 0.17);
        brass(at + wait, midi - (midi === 79 ? 7 : 12), hold, 0.1);
        tone(at + wait, 130, { gain: 0.22, decay: 0.16, to: 80 });
      }
      for (const midi of [48, 60, 64]) brass(at + 0.9, midi, 0.9, 0.07);
      hit(at + 0.9, hz(84), BELL, 0.13, true);
      toot(at + 1.35, 0.08, 0.06);
      toot(at + 1.62, 0.55, 0.065);
      sparkle(at + 2.0, 0.05);
    },
  };

  const strings = new Map<number, AudioBuffer>();
  const lengthOf = (made: number) => Math.round(rate / hz(made));
  /** A plucked string: a burst of noise that goes round and round and softens. */
  function string(made: number): AudioBuffer {
    let ready = strings.get(made);
    if (!ready) {
      const round = lengthOf(made);
      const data = new Float32Array(Math.ceil(1.8 * rate));
      let soft = 0;
      for (let i = 0; i < data.length; i++) {
        if (i < round) data[i] = soft += (Math.random() * 2 - 1 - soft) * 0.35;
        else data[i] = 0.4985 * (data[i - round]! + (data[i - round - 1] ?? 0));
      }
      ready = buffer(data);
      strings.set(made, ready);
    }
    return ready;
  }
  function pluck(at: number, midi: number, gain: number, to: AudioNode): void {
    const made = Math.round(midi / STRING_STEP) * STRING_STEP;
    const source = ctx.createBufferSource();
    source.buffer = string(made);
    source.playbackRate.value = (hz(midi) * (lengthOf(made) + 0.5)) / rate;
    voice(source, source, at, { gain, hold: 0.3, decay: 1.1 }, to);
  }

  const last = new Map<SoundName, { at: number; step: number }>();
  let playing: { at: number; end: number }[] = [];

  return {
    out,
    string,
    /** Plays one sound at a time of the context's clock. Too many at once: the extra ones are dropped. */
    strike(name: SoundName, at: number): void {
      const moment = MOMENTS.includes(name);
      const before = last.get(name);
      const gap = before ? Math.abs(at - before.at) : Infinity;
      playing = playing.filter((p) => p.end > ctx.currentTime);
      if (gap < (moment ? 0.4 : 0.03)) return;
      if (!moment && playing.filter((p) => p.at <= at && p.end > at).length >= 8) return;
      const step = before && gap < 1.2 ? before.step + 1 : 0;
      last.set(name, { at, step });
      end = at;
      sounds[name](at, step);
      playing.push({ at, end });
      if (moment) {
        duck.gain.setTargetAtTime(0.3, at, 0.08);
        duck.gain.setTargetAtTime(1, end - 0.3, 0.6);
      }
    },
    /** A fader for one stretch of music. */
    fader: (level: number) => gainTo(duck, level),
    note(n: Note, at: number, to: AudioNode): void {
      if (n.voice === 'chuff') noise(at, 1900, { attack: 0.02, decay: 0.12, gain: n.gain * 0.09, q: 0.5, to: 900 }, to);
      else if (n.voice === 'felt') {
        tone(at, hz(n.pitch), { type: 'triangle', cut: 1100, attack: 0.012, decay: 1.7, gain: n.gain * 0.5 }, to);
        tone(at, hz(n.pitch) * 2, { attack: 0.006, decay: 0.5, gain: n.gain * 0.06 }, to);
      } else pluck(at, n.pitch, n.gain * (n.voice === 'bass' ? 1.1 : 0.9), to);
    },
  };
}

// ---- The live game --------------------------------------------------------

const MUTE_KEY = 'rallare:muted';
const MUSIC_KEY = 'rallare:music';
const listeners = new Set<() => void>();

function saved(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

let state: SoundState = { muted: saved(MUTE_KEY) === '1', music: saved(MUSIC_KEY) !== '0', tension: false };
let ctx: AudioContext | null = null;
let live: ReturnType<typeof desk> | null = null;
interface Song { fader: GainNode; timer?: ReturnType<typeof setTimeout> }
let song: Song | null = null;
let strung: 'no' | 'soon' | 'yes' = 'no';
/** Sounds from before the desk was there, with the time they were due. */
let early: { name: SoundName; due: number }[] = [];
/** A sound that comes later than this after what it belongs to is worse than none, in milliseconds. */
const TOO_LATE = 300;
/** Browsers keep the page silent until the player has touched it. */
const touched = () => navigator.userActivation?.hasBeenActive !== false;

function change(next: Partial<SoundState>, key?: string, value?: boolean): void {
  state = { ...state, ...next };
  if (key) try { localStorage.setItem(key, value ? '1' : '0'); } catch { /* no storage: this page only */ }
  if (live && ctx) live.out.gain.setTargetAtTime(state.muted ? 0 : 1, ctx.currentTime, 0.03);
  if (!state.muted) wake();
  tuneIn();
  for (const listener of listeners) listener();
}

/** Makes the context and the desk. All of it at once costs a slow computer a tenth of a second, so one part in each idle moment. */
function prepare(): void {
  if (ctx || typeof AudioContext === 'undefined') return;
  const clock = ctx = new AudioContext();
  inIdle(() => {
    const room = roomNoise(clock.sampleRate);
    inIdle(() => {
      const hiss = hissNoise(clock.sampleRate);
      inIdle(() => {
        live = desk(clock, { room, hiss });
        live.out.gain.value = state.muted ? 0 : 1;
        const now = performance.now();
        for (const { name, due } of early) if (now - due < TOO_LATE) live.strike(name, clock.currentTime + 0.005 + Math.max(0, due - now) / 1000);
        early = [];
        tuneIn();
      });
    });
  });
}

/** The desk, once the player has touched the page. */
function wake(): ReturnType<typeof desk> | null {
  if (!touched()) return null;
  prepare();
  if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => {});
  return live;
}

/** Makes the strings of the music, one in each idle moment, and then begins to play. */
function tuneStrings(player: ReturnType<typeof desk>, pitch: number): void {
  inIdle(() => {
    player.string(pitch);
    if (pitch < STRINGS.high) tuneStrings(player, pitch + STRING_STEP);
    else { strung = 'yes'; tuneIn(); }
  });
}

/** Starts or stops the music to match the settings and the tab. */
function tuneIn(): void {
  const wanted = live && touched() && state.music && !state.muted && !document.hidden;
  if (!live || !ctx || !!wanted === !!song) return;
  const clock = ctx;
  if (!song && strung !== 'yes') {
    if (strung === 'no') { strung = 'soon'; tuneStrings(live, STRINGS.low); }
    return;
  }
  if (song) {
    const { fader, timer } = song;
    clearTimeout(timer);
    fader.gain.cancelScheduledValues(clock.currentTime);
    fader.gain.setTargetAtTime(0, clock.currentTime, 0.25);
    setTimeout(() => fader.disconnect(), 2000);
    song = null;
    return;
  }
  const player = live;
  const compose = composer(Math.random() * 2 ** 32);
  const mine: Song = { fader: player.fader(0) };
  song = mine;
  mine.fader.gain.setTargetAtTime(MUSIC_LEVEL, clock.currentTime, 1.5);
  let next = clock.currentTime + 0.4;
  let waiting: { note: Note; at: number }[] = [];
  const write = () => {
    // After a long stall, go on from now instead of catching up.
    const now = clock.currentTime;
    next = Math.max(next, now + 0.05);
    while (next < now + 1) {
      const bar = compose(state.tension);
      for (const note of bar.notes) waiting.push({ note, at: next + note.at });
      next += bar.seconds;
    }
    // Only what sounds soon: a whole bar at once would hold a slow computer for longer than a frame.
    waiting = waiting.filter(({ note, at }) => {
      if (at > now + 0.8) return true;
      if (at >= now) player.note(note, at, mine.fader);
      return false;
    });
    mine.timer = setTimeout(write, 200);
  };
  write();
}

if (typeof document !== 'undefined') {
  const touch = () => {
    if (state.muted || (ctx?.state === 'running' && song)) return;
    wake();
    tuneIn();
  };
  for (const event of ['pointerdown', 'pointerup', 'keydown']) addEventListener(event, touch, { capture: true, passive: true });
  document.addEventListener('visibilitychange', tuneIn);
  // Before the first press, or that press waits for it. After the Board has opened.
  setTimeout(() => { if (!state.muted) inIdle(prepare); }, 3000);
}

export const sound = {
  get muted(): boolean { return state.muted; },
  setMuted(next: boolean): void { change({ muted: next }, MUTE_KEY, next); },
  /** Whether background music is on. It starts after the first touch or key. */
  get music(): boolean { return state.music; },
  setMusic(on: boolean): void { change({ music: on }, MUSIC_KEY, on); },
  /** On in the Final round: the music turns darker and a little faster from the next bar. */
  setTension(on: boolean): void { if (on !== state.tension) change({ tension: on }); },
  /** For useSyncExternalStore. The same object until something changes. */
  snapshot(): SoundState { return state; },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Plays a sound now, or after `delay` milliseconds. Does nothing when muted or without audio. */
  play(name: SoundName, delay = 0): void {
    if (state.muted) return;
    const player = wake();
    if (player && ctx) player.strike(name, ctx.currentTime + 0.005 + delay / 1000);
    else if (ctx) early.push({ name, due: performance.now() + delay });
  },
};
