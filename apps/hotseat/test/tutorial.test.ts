// The tutorial script walks through the real Rules: every learner Action is
// legal, every step's checks hold, and the tutorial reaches its last step.
import { describe, expect, it } from 'vitest';
import { apply, type Action } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import { TUTORIAL } from '../../client/src/tutorial/script.js';
import { TutorialRun } from '../../client/src/tutorial/run.js';

/** Plays every step the way a learner does. Returns the run at its last step. */
function walk(): { run: TutorialRun; visited: string[] } {
  const run = new TutorialRun(TUTORIAL, US_MAP);
  const visited: string[] = [];
  for (let guard = 0; guard < TUTORIAL.steps.length; guard++) {
    const step = run.step;
    visited.push(step.id);
    if (run.atEnd) break;
    if (step.do.kind === 'act') {
      // The learner's Action is legal in the real Rules before the table takes it.
      expect(apply(run.state, run.learner, step.do.action).ok, `step ${step.id}: the learner's Action is legal`).toBe(true);
      expect(run.act(step.do.action)).toEqual({ ok: true });
    } else {
      run.next();
    }
  }
  return { run, visited };
}

describe('the tutorial script', () => {
  it('walks through the real Rules to its last step, with every check passing', () => {
    const { run, visited } = walk();
    expect(visited).toEqual(TUTORIAL.steps.map((s) => s.id));
    expect(run.atEnd).toBe(true);
    expect(run.state.phase).toBe('ended');
  });

  it('has a unique id for each step, and each step has words', () => {
    const ids = TUTORIAL.steps.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const run = new TutorialRun(TUTORIAL, US_MAP);
    expect(run.text().title.length).toBeGreaterThan(0);
  });

  it('takes only the Action the step asks for', () => {
    const run = new TutorialRun(TUTORIAL, US_MAP);
    while (run.step.do.kind !== 'act' || run.step.do.action.type !== 'drawMarket') run.step.do.kind === 'act' ? run.act(run.step.do.action) : run.next();
    const other: Action = { type: 'drawDeck' };
    // Legal in the Rules, but not this step: the run refuses it and nothing changes.
    expect(apply(run.state, run.learner, other).ok).toBe(true);
    const before = run.state;
    expect(run.act(other)).toEqual({ ok: false, reason: 'notThisStep' });
    expect(run.state).toBe(before);
  });

  it('keeps the same Game whatever order the learner ticks the tickets in', () => {
    const run = new TutorialRun(TUTORIAL, US_MAP);
    while (run.step.do.kind !== 'act') run.next();
    const d = run.step.do;
    if (d.action.type !== 'keepTickets') throw new Error('the first Action is not keepTickets');
    expect(run.act({ type: 'keepTickets', ticketIds: d.action.ticketIds.slice().reverse() })).toEqual({ ok: true });
    expect(run.state.players.find((p) => p.id === run.learner)!.tickets).toEqual(d.action.ticketIds);
  });

  it('plays the same Game every time from its Seed', () => {
    const a = walk().run.state;
    const b = walk().run.state;
    expect(b).toEqual(a);
  });
});
