// The background music, written bar by bar so it never loops: a slow folk rag
// with picked strings, a felt piano tune and a train far away. This file only
// decides which notes to play. sound.ts makes them heard.

export type Instrument = 'pluck' | 'bass' | 'felt' | 'chuff';

export interface Note {
  readonly voice: Instrument;
  /** Seconds after the start of the bar. */
  readonly at: number;
  /** MIDI pitch. A chuff has none (0). */
  readonly pitch: number;
  /** 0 to 1. */
  readonly gain: number;
}

export interface Bar {
  readonly seconds: number;
  readonly notes: readonly Note[];
}

const CALM = [
  'C F C G7 C F G7 C',
  'C E7 Am F C A7 D7 G7',
  'Am F C G Am F Dm7 G7',
  'FM7 Em7 Dm7 C FM7 Em7 Dm7 G7',
  'C C7 F Fm C A7 Dm7 G7',
  'Am7 D7 G C F Dm7 G7 C',
  'C G Am Em F C Dm7 G7',
];
const TENSE = [
  'Am Am F E7 Am Dm E7 Am',
  'Am G F E7 Dm Am E7 E7',
  'Dm Am Dm Am F Dm E7 E7',
];
const CHORDS: Record<string, number[]> = {
  '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], M7: [0, 4, 7, 11],
};
const ROOTS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9 };
const SCALE = [0, 2, 4, 5, 7, 9, 11];

// Eight eighths: which string of the chord the fingers pick, '.' is a rest.
const PICKS = ['.1.2.1.0', '..2.1.2.', '.0.1.2.1', '0.12..1.', '..1..2.1'];
const PICKS_TENSE = ['0.10.120', '01.01.02'];
// The tune's rhythms, in eighths: the walking bars, and the resting ones.
const WALKS = [[0, 3, 4], [0, 2, 3, 6], [1, 2, 4], [0, 4, 5, 6], [2, 3, 4, 7], [0, 1, 3, 6]];
const RESTS = [[0, 6], [0, 4], [0], [2, 4], [3, 4, 6]];

/** Every pitch from `low` to `high` whose pitch class is in `classes`. */
function pitches(classes: readonly number[], low: number, high: number): number[] {
  const out: number[] = [];
  for (let p = low; p <= high; p++) if (classes.includes(p % 12)) out.push(p);
  return out;
}

const nearest = (pool: readonly number[], to: number) =>
  pool.reduce((best, p) => (Math.abs(p - to) < Math.abs(best - to) ? p : best));

/** A composer for one sitting. Each call writes the next bar. */
export function composer(seed: number): (tense: boolean) => Bar {
  let state = seed >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)]!;
  const other = <T>(from: readonly T[], last: T): T => pick(from.filter((x) => x !== last));
  // A small idea of the tune: when it sounds, and how far it walks each time.
  const idea = (from: readonly number[][]) => pick(from).map((eighth) => ({ eighth, step: pick([-4, -2, -2, 2, 2, 3, 5]) }));

  let bar = 0;
  let section = -1;
  let wasTense = false;
  let song = '';
  let picks = '';
  let key = 0;
  let lead: Instrument | null = null;
  let airy = false;
  let ideas = [idea(WALKS), idea(RESTS)];
  let tune = 74;

  return (tense) => {
    if (bar === 8 || section < 0 || tense !== wasTense) {
      bar = 0;
      section++;
      song = other(tense ? TENSE : CALM, song);
      picks = other(tense ? PICKS_TENSE : PICKS, picks);
      key = tense ? 0 : pick([0, 0, 5, 7]);
      // Begin with the strings alone. Later, rest the tune now and then.
      lead = section === 0 || random() < 0.2 ? null : random() < 0.65 ? 'felt' : 'pluck';
      airy = !tense && section % 4 === 3;
      ideas = [idea(WALKS), idea(RESTS)];
      wasTense = tense;
    }
    const name = song.split(' ')[bar]!;
    const root = (ROOTS[name[0]!]! + key) % 12;
    const chord = CHORDS[name.slice(1)]!.map((n) => (root + n) % 12);
    const eighth = 60 / (tense ? 100 : 82) / 2;
    const notes: Note[] = [];
    const add = (voice: Instrument, when: number, pitch: number, gain: number) => {
      // A light swing, and hands that are never quite exact.
      const swing = when % 2 === 1 && !tense ? 0.18 : 0;
      notes.push({
        voice, pitch,
        at: (when + swing) * eighth + random() * 0.012,
        gain: gain * (0.85 + random() * 0.15),
      });
    };

    const low = nearest(pitches([root], 36, 52), 43);
    const fifth = nearest(pitches([chord[2]!], 36, 52), low - 2);
    if (tense) for (const when of [0, 2, 3, 4, 6, 7]) add('bass', when, low, when % 4 ? 0.45 : 0.8);
    else if (airy) add('bass', 0, low, 0.7);
    else { add('bass', 0, low, 0.8); add('bass', 4, fifth, 0.6); }

    const strings = pitches(chord, 55, 71);
    [...picks].forEach((string, when) => {
      if (string === '.' || random() < 0.1) return;
      add('pluck', when, strings[Math.min(Number(string) + (bar % 2), strings.length - 1)]!, 0.5);
    });
    // Each second bar the thumb rolls the whole chord.
    if (bar % 2 === 0) strings.slice(0, 3).forEach((p, i) => add('pluck', i * 0.12, p, 0.4));
    if (airy) strings.slice(-3).forEach((p, i) => add('felt', 0.1 + i * 0.1, p, 0.35));

    if (lead && !(airy && bar % 2)) {
      // Notes of the scale that do not rub against the chord.
      const kind = SCALE.map((n) => (n + key) % 12)
        .filter((n) => !chord.some((c) => (n - c + 12) % 12 === 1 || (c - n + 12) % 12 === 1));
      const free = pitches([...kind, ...chord], 67, 84);
      const strong = pitches(chord, 67, 84);
      const last = bar === 7;
      for (const { eighth: when, step } of last ? [{ eighth: 0, step: 0 }] : ideas[bar % 4 === 2 ? 1 : 0]!) {
        // The tune turns back before it wanders out of its range.
        const aim = tune + (tune > 80 ? -Math.abs(step) : tune < 70 ? Math.abs(step) : step);
        tune = nearest(when % 4 ? free : strong, aim);
        add(lead, when, tune, when % 4 ? 0.6 : 0.75);
      }
    }

    if (!airy) {
      for (let when = 0; when < 8; when += tense ? 0.5 : 1) {
        if (tense && when % 2 === 1.5) continue;
        add('chuff', when, 0, when % 4 === 0 ? 1 : when % 2 === 0 ? 0.6 : 0.3);
      }
    }
    bar++;
    return { seconds: eighth * 8, notes };
  };
}
