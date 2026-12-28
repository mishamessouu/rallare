// The tutorial script walks through the real Rules: every learner Action is
// legal, every step's checks hold, and the learner reaches the last step.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apply, type Action } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import { TutorialRun } from '../src/tutorial/run.js';
import { TUTORIAL } from '../src/tutorial/script.js';
import { TutorialRoom } from '../src/tutorial/tutorial-room.js';

/** Takes one step the way a learner does, and lets the table play on. */
function advance(run: TutorialRun): void {
  const d = run.step.do;
  if (d.kind === 'act') expect(run.act(d.action), `step ${run.step.id}`).toEqual({ ok: true });
  else run.next();
  while (run.busy) run.play();
}

describe('the tutorial script', () => {
  it('walks through the real Rules to its last step, with every check passing', () => {
    const run = new TutorialRun(TUTORIAL, US_MAP);
    const visited = [run.step.id];
    while (!run.atEnd) { advance(run); visited.push(run.step.id); }
    expect(visited).toEqual(TUTORIAL.steps.map((s) => s.id));
    expect(run.state.phase).toBe('ended');
  });

  it('is short', () => {
    expect(TUTORIAL.steps.length).toBeLessThanOrEqual(13);
  });

  it('lets the learner win with the last Claim, from behind', () => {
    const run = new TutorialRun(TUTORIAL, US_MAP);
    while (run.step.id !== 'lastTurn') advance(run);
    expect(run.facts().behind).toBeGreaterThan(0);
    advance(run);
    const { you, other } = run.facts().totals!;
    expect(you).toBeGreaterThan(other);
  });

  it('takes only the Action the step asks for', () => {
    const run = new TutorialRun(TUTORIAL, US_MAP);
    while (run.step.id !== 'drawMarket') advance(run);
    const other: Action = { type: 'drawDeck' };
    // Legal in the Rules, but not this step: the run refuses it and nothing changes.
    expect(apply(run.state, run.learner, other).ok).toBe(true);
    const before = run.state;
    expect(run.act(other)).toEqual({ ok: false, reason: 'notThisStep' });
    expect(run.state).toBe(before);
  });

  it('keeps the same Game whatever order the learner ticks the tickets in', () => {
    const run = new TutorialRun(TUTORIAL, US_MAP);
    while (run.step.id !== 'keepTickets') advance(run);
    const d = run.step.do;
    if (d.kind !== 'act' || d.action.type !== 'keepTickets') throw new Error('the step does not keep tickets');
    expect(run.act({ type: 'keepTickets', ticketIds: d.action.ticketIds.slice().reverse() })).toEqual({ ok: true });
    expect(run.state.players.find((p) => p.id === run.learner)!.tickets).toEqual(d.action.ticketIds);
  });
});

describe('the tutorial Room', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const start = () => new TutorialRoom({ onAgain: () => {}, onLeave: () => {} });
  const pass = (room: TutorialRoom) => {
    const d = room.coach.step.do;
    if (d.kind === 'act') room.send(d.action); else room.next();
    vi.runAllTimers();
  };

  it('leads a learner to the end, and opens only the move of the step', () => {
    const room = start();
    while (!room.coach.atEnd) {
      const { step } = room.coach;
      const { legal, view } = room.current.state!;
      if (step.do.kind === 'act' && view.phase !== 'choosingTickets') {
        const open = [legal!.deck, legal!.drawTickets, ...legal!.market, ...Object.keys(legal!.payments).map(() => true)].filter(Boolean);
        expect(open.length, `step ${step.id}`).toBe(1);
      } else {
        expect(legal, `step ${step.id}`).toBeNull();
      }
      pass(room);
      expect(room.coach.broken).toBe(false);
      expect(room.coach.index).toBeGreaterThan(TUTORIAL.steps.indexOf(step));
    }
    expect(room.current.state!.final).not.toBeNull();
  });

  it('offers the payment of the script for each Claim', () => {
    const room = start();
    let claims = 0;
    for (; !room.coach.atEnd; pass(room)) {
      const d = room.coach.step.do;
      if (d.kind !== 'act' || d.action.type !== 'claimRoute') continue;
      claims++;
      expect(room.current.state!.legal!.payments[d.action.routeId]!.map((p) => p.cards)).toEqual([d.action.cards]);
    }
    expect(claims).toBeGreaterThan(2);
  });

  it('answers another Action with a hint, and the Game does not change', () => {
    const room = start();
    while (room.coach.step.id !== 'drawMarket') pass(room);
    const { state } = room.current;
    room.send({ type: 'drawDeck' });
    expect(room.coach.hint).toBe(room.coach.text.hint);
    expect(room.current.state).toBe(state);
  });
});
