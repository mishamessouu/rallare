// Runs the tutorial script on a real Game. It holds the one Game state, like
// the hot-seat Host, and every Action goes through `apply`. It knows nothing
// of the screen: the tutorial page and the tests drive it the same way.
import { apply, CARD_COLORS, score, type Action, type Card, type FinalScore, type GameMap, type GameState, type PlayerId } from '@rallare/engine';
import { Host } from '../local/host.js';
import type { LogLine } from '../table-state.js';
import { rulesNumbers, TUTORIAL_NAMES, TUTORIAL_TEXT, type RulesNumbers, type TutorialFacts, type TutorialText } from '../words.js';
import { autoAction, canClaimAnyRoute } from '../local/autoplay.js';
import type { Check, Then, TutorialScript, TutorialStep } from './script.js';

const SEAT_COLORS = ['#0f9d9a', '#e0569b', '#8b5a2b', '#8cc63f'];
/** The most Actions `othersPlay` may take, so a wrong script cannot loop for ever. */
const MAX_OTHER_ACTIONS = 50;

export type Attempt =
  | { ok: true }
  /** The Action is legal, but this step asks for another one. */
  | { ok: false; reason: 'notThisStep' };

/** A step whose checks failed: the script and the Rules disagree. */
export class TutorialBroken extends Error {}

export class TutorialRun {
  readonly host: Host;
  index = 0;
  private before: GameState;

  constructor(readonly script: TutorialScript, map: GameMap) {
    const seats = script.seats.map((id, i) => ({ id, name: TUTORIAL_NAMES[id as keyof typeof TUTORIAL_NAMES] ?? id, color: SEAT_COLORS[i]! }));
    this.host = new Host(map, seats, script.seed);
    this.before = this.host.state;
    this.verify(this.step.pre, 'pre');
  }

  get state(): GameState { return this.host.state; }
  get log(): LogLine[] { return this.host.log; }
  get learner(): PlayerId { return this.script.learner; }
  get step(): TutorialStep { return this.script.steps[this.index]!; }
  get atEnd(): boolean { return this.index === this.script.steps.length - 1; }
  /** The score of the Game as it stands, or the Final score once it has ended. */
  scores(): FinalScore[] { return score(this.state); }

  /** The words of the current step. */
  text(numbers: RulesNumbers = rulesNumbers(this.state.rules)): TutorialText {
    return TUTORIAL_TEXT[this.step.id](numbers, this.facts());
  }

  /** The Game facts the current step's words need, from the Game state and the Map. */
  facts(step: TutorialStep = this.step): TutorialFacts {
    const s = this.state;
    const facts: TutorialFacts = {};
    const action = step.do.kind === 'act' ? step.do.action : null;
    if (action?.type === 'drawMarket') facts.card = s.market[action.index]!;
    const routeId = action?.type === 'claimRoute' ? action.routeId : step.highlight?.find((h) => h.kind === 'route')?.route;
    const route = s.map.routes.find((r) => r.id === routeId);
    if (route) {
      facts.route = { name: this.host.routeName(route.id), length: route.length, color: route.color, points: s.rules.routePoints[route.length] ?? 0 };
    }
    if (action?.type === 'claimRoute') {
      const cards: Card[] = [...CARD_COLORS, 'wild'];
      facts.payment = cards.filter((c) => (action.cards[c] ?? 0) > 0).map((c) => ({ card: c, n: action.cards[c]! }));
    }
    if (action?.type === 'keepTickets') {
      const me = s.players.find((p) => p.id === this.learner)!;
      facts.tickets = me.pendingTickets.map((id) => {
        const t = s.map.tickets.find((x) => x.id === id)!;
        return { name: `${this.host.cityName(t.a)} to ${this.host.cityName(t.b)}`, points: t.points, keep: action.ticketIds.includes(id) };
      });
    }
    if (step.facts?.includes('piecesLeft')) {
      facts.piecesLeft = s.players.find((p) => p.id === this.learner)!.trainPieces;
    }
    if (step.facts?.includes('scores')) {
      facts.scores = score(s).slice().sort((a, b) => a.rank - b.rank).map((x) => ({
        name: this.host.name(x.player), routes: x.routePoints, tickets: x.ticketPoints,
        line: x.longestLine, bonus: x.longestLineBonus, total: x.total, rank: x.rank,
      }));
    }
    return facts;
  }

  /** True if this step waits for this Action from the learner. */
  expects(action: Action): boolean {
    return this.step.do.kind === 'act' && same(sorted(this.step.do.action), sorted(action));
  }

  /** The learner takes an Action. Only the step's own Action goes through. */
  act(action: Action): Attempt {
    const d = this.step.do;
    if (d.kind !== 'act' || !this.expects(action)) return { ok: false, reason: 'notThisStep' };
    // Apply the script's own Action, so the order the learner ticked tickets in cannot change the Game.
    this.apply(this.learner, d.action);
    this.finish();
    return { ok: true };
  }

  /** The learner presses Next on a step that asks for it. */
  next(): void {
    const d = this.step.do;
    if (d.kind === 'act') throw new TutorialBroken(`step ${this.step.id} waits for an Action, not Next`);
    if (d.kind === 'skipAhead') {
      for (let i = 0; i < d.actions; i++) {
        const auto = autoAction(this.state);
        if (!auto) throw new TutorialBroken(`step ${this.step.id}: the Game ended while skipping ahead`);
        this.apply(auto.player, auto.action);
      }
    }
    if (this.atEnd) return;
    this.finish();
  }

  private finish(): void {
    this.verify(this.step.post, 'post');
    this.playThen(this.step.then);
    this.index = Math.min(this.index + 1, this.script.steps.length - 1);
    this.before = this.state;
    this.verify(this.step.pre, 'pre');
  }

  private apply(player: PlayerId, action: Action): void {
    const result = this.host.act(player, action);
    if (!result.ok) {
      throw new TutorialBroken(`step ${this.step.id}: ${player} ${JSON.stringify(action)} was refused: ${result.error.code}`);
    }
  }

  private playThen(then: Then | undefined): void {
    if (!then) return;
    if (then.kind === 'actions') {
      for (const a of then.actions) this.apply(a.player, a.action);
      return;
    }
    for (let i = 0; this.state.phase !== 'ended' && this.state.players[this.state.current]!.id !== this.learner; i++) {
      if (i >= MAX_OTHER_ACTIONS) throw new TutorialBroken(`step ${this.step.id}: the other Players did not finish their Turns`);
      const auto = autoAction(this.state)!;
      this.apply(auto.player, auto.action);
    }
  }

  private verify(checks: Check[] | undefined, when: 'pre' | 'post'): void {
    for (const check of checks ?? []) {
      const problem = failure(this.state, this.before, check);
      if (problem) throw new TutorialBroken(`step ${this.step.id} (${when}): ${problem}`);
    }
  }
}

/** Why a check fails on this state, or null if it holds. */
function failure(state: GameState, before: GameState, check: Check): string | null {
  const player = (id: PlayerId) => state.players.find((p) => p.id === id)!;
  switch (check.kind) {
    case 'phase':
      return state.phase === check.is ? null : `phase is ${state.phase}, not ${check.is}`;
    case 'turnOf': {
      const now = state.players[state.current]!.id;
      return now === check.player ? null : `it is ${now}'s Turn, not ${check.player}'s`;
    }
    case 'refuses': {
      // `apply` never changes the state it is given, so asking is safe.
      const result = apply(state, check.player, check.action);
      if (result.ok) return `the Rules allow ${JSON.stringify(check.action)}`;
      return result.error.code === check.code ? null : `the Rules refuse with ${result.error.code}, not ${check.code}`;
    }
    case 'marketFull':
      return state.market.length === state.rules.marketSize ? null : `the Market has ${state.market.length} cards`;
    case 'marketHas':
      return state.market.includes(check.card) ? null : `the Market has no ${check.card} card`;
    case 'handGained': {
      const was = before.players.find((p) => p.id === check.player)!.hand[check.card];
      const now = player(check.player).hand[check.card];
      return now - was === check.n ? null : `${check.player} gained ${now - was} ${check.card}, not ${check.n}`;
    }
    case 'claimScored': {
      const route = state.map.routes.find((r) => r.id === check.route)!;
      const was = before.players.find((p) => p.id === check.player)!;
      const now = player(check.player);
      if (state.claims[route.id] !== check.player) return `${route.id} is not ${check.player}'s`;
      if (now.routeScore - was.routeScore !== state.rules.routePoints[route.length]) return `the Claim scored ${now.routeScore - was.routeScore}`;
      if (was.trainPieces - now.trainPieces !== route.length) return `the Claim used ${was.trainPieces - now.trainPieces} Train pieces`;
      return null;
    }
    case 'pendingTickets': {
      const n = player(check.player).pendingTickets.length;
      return n === check.n ? null : `${check.player} has ${n} drawn tickets, not ${check.n}`;
    }
    case 'keptTickets': {
      const ids = player(check.player).tickets;
      return same(ids, check.ids) ? null : `${check.player} kept ${ids.join(',')}, not ${check.ids.join(',')}`;
    }
    case 'piecesLeft': {
      const n = player(check.player).trainPieces;
      return n === check.n ? null : `${check.player} has ${n} Train pieces, not ${check.n}`;
    }
    case 'cannotClaim':
      return canClaimAnyRoute(state, check.player) ? `${check.player} can claim a Route` : null;
    case 'finalScore': {
      const s = score(state).find((x) => x.player === check.player)!;
      const best = Math.max(...score(state).map((x) => x.longestLine));
      if (!same(s.ticketsCompleted, check.completed)) return `completed ${s.ticketsCompleted.join(',')}`;
      if (!same(s.ticketsFailed, check.failed)) return `failed ${s.ticketsFailed.join(',')}`;
      if ((s.longestLine === best && s.longestLineBonus > 0) !== check.longestLine) return `Longest line ${s.longestLine} of ${best}`;
      return s.rank === check.rank ? null : `rank ${s.rank}`;
    }
  }
}

/** The kept tickets in one order: the order a Player ticks them does not matter. */
function sorted(action: Action): Action {
  return action.type === 'keepTickets' ? { ...action, ticketIds: action.ticketIds.slice().sort() } : action;
}

/** Two Actions (or values) are the same, with card counts of 0 left out. */
function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(normal(a)) === JSON.stringify(normal(b));
}

function normal(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normal);
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== 0 && v !== undefined)
      .sort(([x], [y]) => x.localeCompare(y));
    return Object.fromEntries(entries.map(([k, v]) => [k, normal(v)]));
  }
  return value;
}
