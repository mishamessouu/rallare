// The tutorial behind the same RoomLink as a real Room, so the normal table
// draws it. It only lets the step's own Action through, plays the other
// Player at a pace a person can follow, and tells the coach what to say.
import type { Action } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import { seatState } from '../local/local-room.js';
import type { LegalNow, RoomLink, RoomSnapshot, SeatProblem, SeatState } from '../table-state.js';
import { TUTORIAL_UI, type TutorialText } from '../words.js';
import { TutorialRun } from './run.js';
import { TUTORIAL, type TutorialStep } from './script.js';

/** What the coach card shows now. */
export interface Coach {
  step: TutorialStep;
  index: number;
  count: number;
  text: TutorialText;
  /** The other Player acts, or the Game rushes ahead: the learner only watches. */
  watching: boolean;
  /** Said when the learner tries something else. `tries` counts them, so the card can react to each one. */
  hint: string | null;
  tries: number;
  atEnd: boolean;
  broken: boolean;
}

/** Milliseconds before each Action of the other Player, and between two frames of the rush to the end. */
const PACE = { other: 1500, rush: 430 };
/** The rush shows this many Claims at once: more than there are Players, so no Claim stops for its own moment. */
const RUSH_CLAIMS = 3;

export class TutorialRoom implements RoomLink {
  readonly run = new TutorialRun(TUTORIAL, US_MAP);
  private snapshot: RoomSnapshot;
  private coachNow: Coach;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** How many Claims the Map has when the rush is over. */
  private rushGoal: number | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly options: { onAgain: () => void; onLeave: () => void; pace?: typeof PACE }) {
    this.snapshot = { code: 'LESSON', lobby: null, lobbyError: null, gone: null, state: this.seat(), online: true, attempts: 0, problem: null, version: 1 };
    this.coachNow = this.freshCoach();
  }

  get current(): RoomSnapshot { return this.snapshot; }
  get coach(): Coach { return this.coachNow; }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  send(action: Action): boolean {
    let sent = false;
    this.guard(() => {
      sent = this.run.act(action).ok;
      if (sent) this.follow();
      else this.hint();
    });
    return sent;
  }

  /** The learner pressed the button on the coach card. */
  next(): void {
    this.guard(() => {
      if (this.run.step.do.kind === 'act' || this.run.busy) return;
      this.run.next();
      this.follow();
    });
  }

  /** The table found a refusal itself, such as a click on another Route. The coach answers instead. */
  refuse(problem: SeatProblem | null): void {
    if (problem) this.hint();
  }

  sendLobby(): void { /* the tutorial has no Lobby */ }
  playAgain(): void { this.options.onAgain(); }
  backToLobby(): void { this.options.onLeave(); }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private hint(): void {
    const { watching, text, tries, step } = this.coachNow;
    const hint = watching ? TUTORIAL_UI.wait : step.do.kind === 'act' ? text.hint ?? null : TUTORIAL_UI.pressNext;
    this.publish({}, { ...this.coachNow, hint, tries: tries + 1 });
  }

  /** Show what just happened, then let the table play on if this step has more. */
  private follow(): void {
    const { busy } = this.run;
    this.publish(
      { state: this.seat(), version: this.snapshot.version + 1 },
      busy ? { ...this.coachNow, watching: true, hint: null } : this.freshCoach(),
    );
    if (!busy) return;
    const pace = this.options.pace ?? PACE;
    const rush = this.run.step.do.kind === 'skipAhead';
    this.timer = setTimeout(() => this.guard(() => {
      this.timer = null;
      if (rush) this.rushOn(); else this.run.play();
      this.follow();
    }), rush ? pace.rush : pace.other);
  }

  /** Plays on to the next few Claims, or to the end of the rush when too few are left for another frame. */
  private rushOn(): void {
    const { run } = this;
    const d = run.step.do;
    if (d.kind !== 'skipAhead') return;
    const claims = () => Object.keys(run.state.claims).length;
    this.rushGoal ??= claims() + d.actions.filter((a) => a.type === 'claimRoute').length;
    const stop = claims() + RUSH_CLAIMS;
    while (run.busy && (claims() < stop || this.rushGoal - claims() < RUSH_CLAIMS)) run.play();
  }

  /** The table as the learner sees it, with only this step's own move open. */
  private seat(): SeatState {
    const seat = seatState(this.run.host, this.run.learner);
    const d = this.run.step.do;
    if (!seat.legal || this.run.busy || d.kind !== 'act') return { ...seat, legal: null };
    return { ...seat, legal: onlyThis(seat.legal, d.action) };
  }

  private freshCoach(): Coach {
    return {
      step: this.run.step, index: this.run.index, count: this.run.script.steps.length, text: this.run.text(),
      watching: false, hint: null, tries: 0, atEnd: this.run.atEnd, broken: false,
    };
  }

  /** A script that does not fit the Rules must not leave the learner stuck without a word. */
  private guard(work: () => void): void {
    try { work(); } catch (error) {
      console.error(error);
      this.publish({}, { ...this.coachNow, broken: true });
    }
  }

  private publish(patch: Partial<RoomSnapshot>, coach: Coach): void {
    this.snapshot = { ...this.snapshot, ...patch };
    this.coachNow = coach;
    for (const listener of this.listeners) listener();
  }
}

function onlyThis(legal: LegalNow, action: Action): LegalNow {
  const payment = action.type === 'claimRoute' ? legal.payments[action.routeId]?.slice(0, 1) : undefined;
  return {
    drawTickets: action.type === 'drawTickets' && legal.drawTickets,
    deck: action.type === 'drawDeck' && legal.deck,
    market: legal.market.map((ok, i) => ok && action.type === 'drawMarket' && action.index === i),
    payments: action.type === 'claimRoute' && payment ? { [action.routeId]: payment } : {},
    why: legal.why,
  };
}
