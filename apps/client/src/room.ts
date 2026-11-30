// The Connection from this browser to one Room (Lobby + Game). Speaks the exact
// online stop-gap protocol (apps/hotseat/online/protocol.ts), shared by the Node
// server and the Cloudflare Worker. The Board holds no rules: it renders what
// the server sends and sends Lobby requests or Actions back.
import { useSyncExternalStore } from 'react';
import type { Action, RuleErrorCode } from '@rallare/engine';
import type { ClientMessage, Gone, LobbyErrorCode, LobbyState, SeatState, ServerMessage } from '../../hotseat/online/protocol.js';
import { forgetToken, loadToken, saveToken, tokenFromHash } from '../../hotseat/src/room-link.js';

const BACKOFF_MS = [500, 1000, 2000, 4000, 8000, 10000];
/** Keeps an idle WebSocket open through proxies. The Worker answers "pong"; the Node server ignores it. */
const PING_MS = 30_000;

export type SeatProblem = RuleErrorCode | 'badMessage' | 'noSeat' | 'notConnected';

export interface RoomSnapshot {
  code: string | null;
  token: string | null;
  lobby: LobbyState | null;
  lobbyError: LobbyErrorCode | null;
  gone: Gone['reason'] | null;
  /** True while the End screen shows, so Play again stays under this Guest's control. */
  atEnd: boolean;
  state: SeatState | null;
  online: boolean;
  attempts: number;
  /** The last Game refusal, until the next Action or the next Turn. */
  problem: SeatProblem | null;
  /** Counts server messages, so a test can wait for the answer to a click. */
  version: number;
}

export class RoomClient {
  private snapshot: RoomSnapshot;
  private socket: WebSocket | null = null;
  private readonly listeners = new Set<() => void>();
  private ping: ReturnType<typeof setInterval> | null = null;

  constructor(code: string | null, hash = '') {
    const hashToken = code ? tokenFromHash(hash) : null;
    if (code && hashToken) saveToken(code, hashToken);
    const token = (code ? loadToken(code) : null) ?? hashToken;
    this.snapshot = {
      code,
      token,
      lobby: null,
      lobbyError: null,
      gone: code ? null : 'noRoom',
      atEnd: false,
      state: null,
      online: false,
      attempts: 0,
      problem: null,
      version: 0,
    };
  }

  get current(): RoomSnapshot {
    return this.snapshot;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(patch: Partial<RoomSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const l of this.listeners) l();
  }

  connect(): void {
    const code = this.snapshot.code;
    if (!code || this.snapshot.gone) return;
    const url = new URL(`/ws?room=${encodeURIComponent(code)}`, location.href);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(url);
    this.socket = ws;
    ws.onopen = () => {
      this.set({ online: true, attempts: 0 });
      const hello: ClientMessage = this.snapshot.token
        ? { type: 'hello', token: this.snapshot.token }
        : { type: 'hello' };
      ws.send(JSON.stringify(hello));
    };
    ws.onmessage = (e) => {
      if (e.data === 'pong') return;
      let message: ServerMessage;
      try {
        message = JSON.parse(String(e.data)) as ServerMessage;
      } catch {
        return;
      }
      const version = this.snapshot.version + 1;
      switch (message.type) {
        case 'state': {
          const before = this.snapshot.state;
          const turnChanged = before !== null && (before.legal === null) !== (message.legal === null);
          this.set({
            state: message,
            lobby: null,
            atEnd: message.view.phase === 'ended',
            version,
            problem: turnChanged ? null : this.snapshot.problem,
          });
          break;
        }
        case 'lobby': {
          let token = this.snapshot.token;
          if (message.you === null && token && code) {
            forgetToken(code);
            token = null;
          }
          if (this.snapshot.atEnd) {
            this.set({ lobby: message, token, version });
          } else {
            this.set({ lobby: message, token, state: null, problem: null, version });
          }
          break;
        }
        case 'welcome': {
          if (code) saveToken(code, message.token);
          this.set({ token: message.token, lobbyError: null, version });
          break;
        }
        case 'lobbyError': {
          this.set({ lobbyError: message.code, version });
          break;
        }
        case 'gone': {
          let token = this.snapshot.token;
          if (message.reason !== 'playing' && code) {
            forgetToken(code);
            token = null;
          }
          this.set({ gone: message.reason, token, version });
          break;
        }
        case 'error': {
          this.set({ problem: message.code, version });
          break;
        }
      }
    };
    ws.onclose = () => {
      if (this.socket !== ws) return;
      this.socket = null;
      if (this.snapshot.gone) return;
      const delay = BACKOFF_MS[Math.min(this.snapshot.attempts, BACKOFF_MS.length - 1)]!;
      this.set({ online: false, attempts: this.snapshot.attempts + 1 });
      setTimeout(() => this.connect(), delay);
    };
    this.ping ??= setInterval(() => {
      if (this.socket?.readyState === WebSocket.OPEN) this.socket.send('ping');
    }, PING_MS);
  }

  private sendRaw(message: ClientMessage): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  send(action: Action): void {
    if (!this.sendRaw({ type: 'act', action })) {
      this.set({ problem: 'notConnected' });
      return;
    }
    if (this.snapshot.problem) this.set({ problem: null });
  }

  sendLobby(message: ClientMessage): void {
    if (this.snapshot.lobbyError) this.set({ lobbyError: null });
    this.sendRaw(message);
  }

  playAgain(): void {
    this.set({ atEnd: false, state: null, problem: null });
    this.sendLobby({ type: 'again' });
  }

  backToLobby(): void {
    this.set({ atEnd: false, state: null, problem: null });
  }

  /** Show a refusal the Board found itself, from the reasons the server sent. */
  refuse(problem: SeatProblem | null): void {
    this.set({ problem });
  }
}

export function useRoom(room: RoomClient): RoomSnapshot {
  return useSyncExternalStore(room.subscribe, () => room.current);
}
