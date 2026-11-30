// The Connection from this browser to one Seat. It speaks the online
// stop-gap protocol (apps/hotseat/online/protocol.ts), the same as the 2D
// Seat page, so it works against the Node server and the Cloudflare Worker.
// The Board holds no rules: it shows the state the server sends and sends
// Actions back.
import { useSyncExternalStore } from 'react';
import type { Action, RuleErrorCode } from '@rallare/engine';
import type { ClientMessage, SeatState, ServerMessage } from '../../hotseat/online/protocol.js';

const BACKOFF_MS = [500, 1000, 2000, 4000, 8000, 10000];
/** Keeps an idle WebSocket open through proxies. The Worker answers "pong"; the Node server ignores it. */
const PING_MS = 30_000;

export type SeatProblem = RuleErrorCode | 'badMessage' | 'noSeat' | 'notConnected';

export interface SeatSnapshot {
  token: string;
  state: SeatState | null;
  online: boolean;
  attempts: number;
  /** The last refusal, until the next Action or the next Turn. */
  problem: SeatProblem | null;
  /** Counts server messages, so a test can wait for the answer to a click. */
  version: number;
}

export class Seat {
  private snapshot: SeatSnapshot;
  private socket: WebSocket | null = null;
  private readonly listeners = new Set<() => void>();
  private ping: ReturnType<typeof setInterval> | null = null;

  constructor(token: string) {
    this.snapshot = { token, state: null, online: false, attempts: 0, problem: null, version: 0 };
  }

  get current(): SeatSnapshot {
    return this.snapshot;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(patch: Partial<SeatSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const l of this.listeners) l();
  }

  connect(): void {
    if (!this.snapshot.token) return;
    const url = new URL(`ws?seat=${encodeURIComponent(this.snapshot.token)}`, location.href);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(url);
    this.socket = ws;
    ws.onopen = () => this.set({ online: true, attempts: 0 });
    ws.onmessage = (e) => {
      if (e.data === 'pong') return;
      let message: ServerMessage;
      try {
        message = JSON.parse(String(e.data)) as ServerMessage;
      } catch {
        return;
      }
      const version = this.snapshot.version + 1;
      if (message.type === 'state') {
        const before = this.snapshot.state;
        // A new Turn clears an old refusal.
        const turnChanged = before !== null && (before.legal === null) !== (message.legal === null);
        this.set({ state: message, version, problem: turnChanged ? null : this.snapshot.problem });
      } else if (message.type === 'error') {
        this.set({ problem: message.code, version });
      }
    };
    ws.onclose = () => {
      if (this.socket !== ws) return;
      this.socket = null;
      const delay = BACKOFF_MS[Math.min(this.snapshot.attempts, BACKOFF_MS.length - 1)]!;
      this.set({ online: false, attempts: this.snapshot.attempts + 1 });
      setTimeout(() => this.connect(), delay);
    };
    this.ping ??= setInterval(() => {
      if (this.socket?.readyState === WebSocket.OPEN) this.socket.send('ping');
    }, PING_MS);
  }

  send(action: Action): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      this.set({ problem: 'notConnected' });
      return;
    }
    if (this.snapshot.problem) this.set({ problem: null });
    const message: ClientMessage = { type: 'act', action };
    this.socket.send(JSON.stringify(message));
  }

  /** Show a refusal the Board found itself, from the reasons the server sent. */
  refuse(problem: SeatProblem | null): void {
    this.set({ problem });
  }
}

export function useSeat(seat: Seat): SeatSnapshot {
  return useSyncExternalStore(seat.subscribe, () => seat.current);
}
