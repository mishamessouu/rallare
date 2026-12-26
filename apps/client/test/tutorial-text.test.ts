// Every number in the tutorial and the Rules card comes from the rules config
// or FIXED_RULES at run time. The test renders all the words twice: with the
// real numbers, and with made-up numbers that no text would type by chance.
// A number that does not change with the made-up rules was typed into the
// text, and the test fails on it.
import { describe, expect, it } from 'vitest';
import { CARD_COLORS, DEFAULT_RULES, FIXED_RULES } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import { pointsRows, rulesCard, rulesNumbers, TUTORIAL_TEXT, type RulesNumbers, type TutorialFacts, type TutorialText } from '../src/words.js';
import { TUTORIAL } from '../src/tutorial/script.js';
import { TutorialRun } from '../src/tutorial/run.js';

/** Made-up rules: every number distinct, and all of them 100 or more. */
const MADE_UP: RulesNumbers = {
  rules: {
    trainPieces: 101, cardsPerColor: 102, wildCards: 103, startingHand: 104, marketSize: 105, marketWildLimit: 106,
    startingTickets: { draw: 107, keepAtLeast: 108 }, ticketDraw: { draw: 109, keepAtLeast: 110 },
    finalRoundAt: 111, longestLineBonus: 112,
    routePoints: { 121: 131, 122: 132, 123: 133, 124: 134, 125: 135, 126: 136 },
  },
  fixed: { drawsPerTurn: 141, minPlayers: 142, maxPlayers: 143, playersForBothDoubleRoutes: 144 },
  colours: 145,
};

const NUMBER_WORDS = /\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|twenty|forty|fifty|half|twice|dozen)\b/i;

/** Every number in a value, deep: the values of the numbers config, or of the Game facts. */
function numbersIn(value: unknown): Set<number> {
  const out = new Set<number>();
  const visit = (v: unknown, key?: string) => {
    if (typeof v === 'number') out.add(v);
    else if (typeof v === 'string') for (const m of v.match(/\d+/g) ?? []) out.add(Number(m));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (/^\d+$/.test(k)) out.add(Number(k)); visit(x, k); }
    void key;
  };
  visit(value);
  return out;
}

const textOf = (t: TutorialText) => [t.title, ...t.lines, t.next, t.hint, t.after].filter(Boolean).join('\n');

function cardText(n: RulesNumbers): string {
  const card = rulesCard(n);
  const table = pointsRows(n.rules).map((r) => `${r.length} ${r.points}`);
  return [card.title, ...card.sections.flatMap((s) => [s.head, ...s.items]), ...table].join('\n');
}

/** Each step's facts, from a walk through the real Game. */
function stepFacts(): { id: keyof typeof TUTORIAL_TEXT; facts: TutorialFacts }[] {
  const run = new TutorialRun(TUTORIAL, US_MAP);
  const out: { id: keyof typeof TUTORIAL_TEXT; facts: TutorialFacts }[] = [];
  for (;;) {
    out.push({ id: run.step.id, facts: run.facts() });
    if (run.atEnd) return out;
    const d = run.step.do;
    if (d.kind === 'act') run.act(d.action); else run.next();
    while (run.busy) run.play();
  }
}

/** The numbers in the text that are neither rules numbers nor Game facts. */
function strays(text: string, allowed: Set<number>): number[] {
  return (text.match(/\d+/g) ?? []).map(Number).filter((n) => !allowed.has(n));
}

describe('the numbers in the tutorial and the Rules card', () => {
  const steps = stepFacts();

  it('come from the rules config: made-up rules change every number that is not a Game fact', () => {
    for (const { id, facts } of steps) {
      const text = textOf(TUTORIAL_TEXT[id](MADE_UP, facts));
      const allowed = new Set([...numbersIn(MADE_UP), ...numbersIn(facts)]);
      expect(strays(text, allowed), `step ${id}: numbers typed into the text`).toEqual([]);
    }
    expect(strays(cardText(MADE_UP), numbersIn(MADE_UP)), 'Rules card: numbers typed into the text').toEqual([]);
  });

  it('match the engine constants with the real rules', () => {
    const real = rulesNumbers(DEFAULT_RULES);
    expect(real.fixed).toBe(FIXED_RULES);
    expect(real.colours).toBe(CARD_COLORS.length);
    for (const { id, facts } of steps) {
      const text = textOf(TUTORIAL_TEXT[id](real, facts));
      expect(strays(text, new Set([...numbersIn(real), ...numbersIn(facts)])), `step ${id}`).toEqual([]);
    }
    expect(strays(cardText(real), numbersIn(real))).toEqual([]);
    // The points table is the engine's table, row by row.
    expect(Object.fromEntries(pointsRows(DEFAULT_RULES).map((r) => [r.length, r.points]))).toEqual(DEFAULT_RULES.routePoints);
  });

  it('state every rules number in the Rules card', () => {
    const said = new Set((cardText(MADE_UP).match(/\d+/g) ?? []).map(Number));
    const { routePoints: _table, ...rules } = MADE_UP.rules;
    const every = [...numbersIn({ ...MADE_UP, rules })];
    expect(every.filter((n) => !said.has(n))).toEqual([]);
  });

  it('are never written as words', () => {
    const real = rulesNumbers(DEFAULT_RULES);
    for (const { id, facts } of steps) {
      expect(textOf(TUTORIAL_TEXT[id](real, facts)), `step ${id}`).not.toMatch(NUMBER_WORDS);
    }
    expect(cardText(real)).not.toMatch(NUMBER_WORDS);
  });
});
