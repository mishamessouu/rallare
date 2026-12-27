// A whole Game in this browser, behind the same RoomLink as a real Room. The
// sandbox page and the tutorial use it, so every screen can be built and
// tested without a server. Online play never uses it: there the server
// decides (ADR-0001).
import { apply, legalActions, score, type Action, type PlayerId, type RouteId, type RuleErrorCode, type SeatConfig } from '@rallare/engine';
import { PLAYER_COLORS } from '../../../server/src/protocol.js';
import { seatState as fromMessage } from '../room.js';
import type { RoomLink, RoomSnapshot, SeatProblem, SeatState } from '../table-state.js';
import { autoAction, chooseTickets } from './autoplay.js';
import type { Host } from './host.js';

const LOG_LINES = 30;

/** What `player` sees of a local Game now: the picture the Room server would send, read the same way. */
export function seatState(host: Host, player: PlayerId): SeatState {
  const { state } = host;
  const legal = legalActions(state, player);
  const claimable = new Set(legal.map((a) => (a.type === 'claimRoute' ? a.routeId : '')));
  const why: Record<RouteId, RuleErrorCode> = {};
  for (const { id } of state.map.routes) {
    if (claimable.has(id) || state.claims[id] !== undefined) continue;
    const tried = apply(state, player, { type: 'claimRoute', routeId: id, cards: {} });
    if (!tried.ok) why[id] = tried.error.code;
  }
  return fromMessage({
    type: 'game',
    you: player,
    view: host.view(player),
    seats: state.players.map(({ id, name, color }) => ({ id, name, color, connected: true })),
    log: host.events.slice(-LOG_LINES),
    turns: host.turns,
    legal,
    why,
    final: state.phase === 'ended' ? score(state) : null,
  });
}

export const LOCAL_SEATS: SeatConfig[] = [
  { id: 's0', name: 'Anna', color: PLAYER_COLORS[0]! },
  { id: 's1', name: 'Bea', color: PLAYER_COLORS[1]! },
  { id: 's2', name: 'Cem', color: PLAYER_COLORS[2]! },
  { id: 's3', name: 'Dag', color: PLAYER_COLORS[3]! },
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

  send(action: Action): boolean {
    const result = this.host.act(this.options.you, action);
    if (result.ok) this.changed(); else this.refuse(result.error.code);
    return result.ok;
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
    return other ? { player: other.id, action: { type: 'keepTickets', ticketIds: chooseTickets(state, other.id) } } : null;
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
