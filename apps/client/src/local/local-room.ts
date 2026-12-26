// A whole Game in this browser, behind the same RoomLink as a real Room. The
// sandbox page and the tutorial use it, so every screen can be built and
// tested without a server. Online play never uses it: there the server
// decides (ADR-0001).
import { score, type Action, type GameMap, type PlayerId, type SeatConfig } from '@rallare/engine';
import type { LegalNow, Payment, RoomLink, RoomSnapshot, SeatProblem, SeatState } from '../table-state.js';
import { autoAction } from './autoplay.js';
import type { Host } from './host.js';
import { bestTry, paymentOptions } from './payment.js';

const LOG_LINES = 30;

/** What `player` sees of a local Game now. */
export function seatState(host: Host, player: PlayerId): SeatState {
  const state = host.state;
  const view = host.view(player);
  const scores = score(state);
  const rule = state.phase === 'choosingTickets' ? state.rules.startingTickets : state.rules.ticketDraw;
  return {
    you: player,
    view,
    seats: state.players.map((p) => ({ id: p.id, name: p.name, color: p.color, connected: true })),
    log: host.log.slice(-LOG_LINES),
    lines: Object.fromEntries(scores.map((s) => [s.player, s.longestLine])),
    completed: scores.find((s) => s.player === player)?.ticketsCompleted ?? [],
    keepAtLeast: Math.min(rule.keepAtLeast, view.me.pendingTickets.length),
    secondDraw: view.currentPlayer === player && state.drawsThisTurn > 0,
    turns: host.turns,
    legal: legalNow(host, player),
    final: state.phase === 'ended' ? scores : null,
  };
}

function legalNow(host: Host, player: PlayerId): LegalNow | null {
  const state = host.state;
  const view = host.view(player);
  if (state.phase === 'ended' || state.phase === 'choosingTickets') return null;
  if (view.currentPlayer !== player || view.me.pendingTickets.length > 0) return null;
  const legal: LegalNow = {
    drawTickets: host.allows(player, { type: 'drawTickets' }),
    deck: host.allows(player, { type: 'drawDeck' }),
    market: view.market.map((_, index) => host.allows(player, { type: 'drawMarket', index })),
    payments: {},
    why: {},
  };
  for (const route of state.map.routes) {
    if (state.claims[route.id]) continue;
    const options: Payment[] = paymentOptions(state, player, route);
    if (options.length > 0) { legal.payments[route.id] = options; continue; }
    const error = host.check(player, { type: 'claimRoute', routeId: route.id, cards: bestTry(state, player, route) });
    if (error) legal.why[route.id] = error.code;
  }
  return legal;
}

export const LOCAL_SEATS: SeatConfig[] = [
  { id: 's0', name: 'Anna', color: '#0f9d9a' },
  { id: 's1', name: 'Bea', color: '#e0569b' },
  { id: 's2', name: 'Cem', color: '#8b5a2b' },
  { id: 's3', name: 'Dag', color: '#8cc63f' },
];

export interface LocalRoomOptions {
  /** The Player this browser plays. */
  you: PlayerId;
  /** Milliseconds between two Actions of the other Players. Null: they never act by themselves. */
  pace: number | null;
  /** Called after "Play again". */
  onAgain?: () => void;
}

export class LocalRoom implements RoomLink {
  private snapshot: RoomSnapshot;
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(readonly host: Host, private readonly options: LocalRoomOptions) {
    this.snapshot = { code: 'LOCAL', lobby: null, lobbyError: null, gone: null, state: seatState(host, options.you), online: true, attempts: 0, problem: null, version: 1 };
    this.schedule();
  }

  get current(): RoomSnapshot { return this.snapshot; }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  send(action: Action): void {
    const result = this.host.act(this.options.you, action);
    if (!result.ok) { this.refuse(result.error.code); return; }
    this.changed();
  }

  sendLobby(): void { /* a local Game has no Lobby */ }
  playAgain(): void { this.options.onAgain?.(); }
  backToLobby(): void { this.options.onAgain?.(); }
  refuse(problem: SeatProblem | null): void { this.set({ problem }); }

  /** Draw the Game again after somebody else changed the Host. */
  changed(): void {
    this.set({ state: seatState(this.host, this.options.you), problem: null, version: this.snapshot.version + 1 });
    this.schedule();
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private set(patch: Partial<RoomSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }

  /** Lets the other Players act, one Action at a time. */
  private schedule(): void {
    if (this.options.pace === null || this.timer) return;
    const next = nextAuto(this.host, this.options.you);
    if (!next) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.host.act(next.player, next.action);
      this.changed();
    }, this.options.pace);
  }
}

/** The next Action of anybody but `you`, or null when the Game waits for `you` or has ended. */
export function nextAuto(host: Host, you: PlayerId | null): { player: PlayerId; action: Action } | null {
  const state = host.state;
  if (state.phase === 'ended') return null;
  if (state.phase === 'choosingTickets') {
    const other = state.players.find((p) => p.id !== you && p.pendingTickets.length > 0);
    return other ? { player: other.id, action: { type: 'keepTickets', ticketIds: other.pendingTickets.slice(0, state.rules.startingTickets.keepAtLeast) } } : null;
  }
  const next = autoAction(state);
  return next && next.player !== you ? next : null;
}

/** Plays every Player by itself until `turns` Turns have passed, or the Game ends. */
export function fastForward(host: Host, turns: number): void {
  for (let i = 0; i < 5000 && host.turns < turns; i++) {
    const next = nextAuto(host, null);
    if (!next || !host.act(next.player, next.action).ok) return;
  }
}
