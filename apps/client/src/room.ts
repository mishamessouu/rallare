// The Connection from this browser to one Room, and the only file that knows
// the Room server's messages (apps/server/PROTOCOL.md). It decides no rule:
// it turns what the server sends into what the screens read, sends Lobby
// requests and Actions back, and keeps the Connection alive.
import { useSyncExternalStore } from 'react';
import { CARD_COLORS, DEFAULT_RULES, type Action, type CardColor, type GameEvent, type Hand, type PlayerId, type RouteId } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import { PING, PONG, PROTOCOL_VERSION, type ClientMessage, type Created, type GameMessage, type HttpError, type ServerMessage } from '../../server/src/protocol.js';
import type { LegalNow, LobbyRequest, LogLine, Payment, RoomLink, RoomSnapshot, SeatProblem, SeatState } from './table-state.js';
import { forgetToken, loadToken, saveName, saveToken } from './room-link.js';
import { LOG } from './words.js';

/** How long to wait before each new try to connect. The last one repeats. */
const BACKOFF_MS = [300, 1000, 2000, 4000, 8000];
/** Keeps an idle Connection open through proxies, and finds a dead one. */
const PING_MS = 20_000;
/** No answer to a ping in this time: the Connection is dead, whatever the browser says. */
const PONG_MS = 5000;
/** A new Connection takes longer: the Room may have to wake up. */
const CONNECT_MS = 10_000;
/** A Player away for this long may be given up on. */
const AWAY_MS = 60_000;
/** Nothing from the Room for this long: ask it to look for Connections that died without a word. */
const QUIET_MS = 60_000;

/** The Guest tokens of the Rooms made on this page. A browser that stores nothing still needs one to open its own Room. */
const madeHere = new Map<string, string>();

/** Makes a Room with this person as its Host. Their Guest token stays in this browser, so the Room page knows them. */
export async function createRoom(name: string): Promise<{ code: string } | { error: 'badName' | 'busy' | 'offline' }> {
  let response: Response;
  try {
    response = await fetch('/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
  } catch {
    return { error: 'offline' };
  }
  const body = await response.json().catch(() => ({ error: 'busy' })) as Created | HttpError;
  if ('error' in body) return { error: body.error === 'badName' ? 'badName' : 'busy' };
  madeHere.set(body.code, body.token);
  saveToken(body.code, body.token);
  saveName(name.trim());
  return { code: body.code };
}

export class RoomClient implements RoomLink {
  private snapshot: RoomSnapshot;
  private token: string | null;
  private socket: WebSocket | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private pong: ReturnType<typeof setTimeout> | null = null;
  /** The End screen stays until this Guest leaves it, also when somebody else plays again first. */
  private atEnd = false;
  /** An Action is on its way. A second click must not become a second Action. */
  private waiting = false;
  /** A join is on its way, or answered. A second click must not become a second join. */
  private joining = false;
  /** When this page first saw each absent Player away. */
  private readonly awaySince = new Map<PlayerId, number>();
  private heardAt = Date.now();
  private readonly listeners = new Set<() => void>();

  constructor(code: string | null) {
    this.token = code ? loadToken(code) ?? madeHere.get(code) ?? null : null;
    this.snapshot = { code, lobby: null, lobbyError: null, gone: code ? null : 'noRoom', state: null, online: false, attempts: 0, problem: null, version: 0 };
  }

  get current(): RoomSnapshot {
    return this.snapshot;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Connects, and stays connected until this Guest is out of the Room. Call it once. */
  connect(): void {
    if (this.finished) return;
    this.open();
    setInterval(() => this.tick(), PING_MS);
    // A phone or a laptop that wakes up should not wait for the next try.
    if (typeof document === 'undefined') return;
    window.addEventListener('online', this.wake);
    document.addEventListener('visibilitychange', this.wake);
  }

  send(action: Action): boolean {
    if (this.waiting) return false;
    this.waiting = this.write({ type: 'action', action });
    this.set({ problem: this.waiting ? null : 'notConnected' });
    // A person waits now: find a dead Connection in seconds, not at the next ping.
    this.ping();
    return this.waiting;
  }

  sendLobby(message: LobbyRequest): void {
    if (message.type === 'join' || message.type === 'name') saveName(message.name.trim());
    if (this.snapshot.lobbyError) this.set({ lobbyError: null });
    if (message.type === 'join' && this.joining) return;
    const sent = this.write(message);
    if (message.type === 'join') this.joining = sent;
    this.ping();
  }

  /** The Final scores stay on screen until the Room answers with its Lobby. */
  playAgain(): void {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    this.atEnd = false;
    this.sendLobby({ type: 'again' });
  }

  backToLobby(): void {
    this.atEnd = false;
    this.set({ state: null, problem: null });
  }

  endGame(): void {
    this.sendLobby({ type: 'again' });
  }

  refuse(problem: SeatProblem | null): void {
    this.set({ problem });
  }

  /** True once there is nothing to connect to any more. A person who waits for a Game to end stays connected. */
  private get finished(): boolean {
    return this.snapshot.gone !== null && this.snapshot.gone !== 'playing';
  }

  private set(patch: Partial<RoomSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }

  private open(): void {
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.answered();
    const old = this.socket;
    const url = new URL(`/rooms/${this.snapshot.code}/connection`, location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(url);
    this.socket = ws;
    old?.close();
    // The first message is the answer. A network can swallow the try without a word.
    this.pong = setTimeout(() => this.lost(ws), CONNECT_MS);
    ws.onopen = () => {
      this.set({ online: true, attempts: 0 });
      this.write(this.token ? { type: 'hello', token: this.token } : { type: 'hello' });
    };
    ws.onmessage = (e) => {
      this.answered();
      if (e.data !== PONG) this.receive(JSON.parse(String(e.data)) as ServerMessage);
    };
    ws.onclose = () => this.lost(ws);
  }

  private lost(ws: WebSocket): void {
    if (this.socket !== ws) return;
    this.socket = null;
    const unanswered = this.waiting;
    this.waiting = false;
    this.joining = false;
    this.answered();
    ws.close();
    if (this.finished) return;
    const { attempts } = this.snapshot;
    this.set({ online: false, attempts: attempts + 1, ...(unanswered ? { problem: 'notConnected' } : {}) });
    // A little chance keeps four friends from knocking at the same moment after a restart.
    this.retry = setTimeout(() => this.open(), BACKOFF_MS[Math.min(attempts, BACKOFF_MS.length - 1)]! * (0.75 + Math.random() / 2));
  }

  private readonly wake = (): void => {
    if (document.visibilityState === 'hidden' || this.finished) return;
    if (this.retry || this.socket?.readyState === WebSocket.CONNECTING) this.open();
    else this.ping();
  };

  private tick(): void {
    this.ping();
    if (Date.now() - this.heardAt >= QUIET_MS && this.write({ type: 'check' })) this.heardAt = Date.now();
    const { state } = this.snapshot;
    if (state && !state.canEnd && this.canEnd(state)) this.set({ state: { ...state, canEnd: true } });
  }

  private canEnd({ seats, final }: SeatState): boolean {
    const now = Date.now();
    for (const { id, connected } of seats) {
      if (connected) this.awaySince.delete(id);
      else if (!this.awaySince.has(id)) this.awaySince.set(id, now);
    }
    return final === null && [...this.awaySince.values()].some((since) => now - since >= AWAY_MS);
  }

  private ping(): void {
    const ws = this.socket;
    if (ws?.readyState !== WebSocket.OPEN) return;
    ws.send(PING);
    this.pong ??= setTimeout(() => this.lost(ws), PONG_MS);
  }

  private answered(): void {
    if (this.pong) clearTimeout(this.pong);
    this.pong = null;
  }

  private write(message: ClientMessage): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  private receive(message: ServerMessage): void {
    const code = this.snapshot.code!;
    const version = this.snapshot.version + 1;
    this.heardAt = Date.now();
    if (message.type !== 'lobbyError') this.waiting = false;
    switch (message.type) {
      case 'welcome':
        if (message.protocol !== PROTOCOL_VERSION) reloadOnce(message.protocol);
        return;
      case 'joined':
        this.token = message.token;
        saveToken(code, message.token);
        return;
      case 'lobby': {
        const { type: _, ...lobby } = message;
        // The Room does not know this Guest token any more.
        if (lobby.you === null) this.forget();
        this.awaySince.clear();
        this.set({ lobby, gone: null, version, ...(this.atEnd ? {} : { state: null, problem: null }) });
        return;
      }
      case 'game': {
        const before = this.snapshot.state;
        const seen = seatState(message);
        const state = { ...seen, canEnd: this.canEnd(seen) };
        const turnChanged = before !== null && (before.legal === null) !== (state.legal === null);
        const solved = turnChanged || this.snapshot.problem === 'notConnected';
        this.atEnd = state.final !== null;
        this.set({ state, lobby: null, lobbyError: null, gone: null, version, ...(solved ? { problem: null } : {}) });
        return;
      }
      case 'gone':
        if (message.reason !== 'playing') this.forget();
        this.set({ gone: message.reason, lobby: null, state: null, version });
        return;
      case 'lobbyError':
        this.joining = false;
        this.set({ lobbyError: message.code, version });
        return;
      case 'error':
        this.set({ problem: message.code, version });
        return;
    }
  }

  /** Another tab may have taken a Seat since: only the token that this page used is of no use any more. */
  private forget(): void {
    const code = this.snapshot.code!;
    if (this.token && this.token === loadToken(code)) forgetToken(code);
    this.token = null;
  }
}

/** This page is older or newer than the server. Loads the page again, once for each server version. */
function reloadOnce(protocol: number): void {
  const key = 'rallare:reloaded-for';
  try {
    if (sessionStorage.getItem(key) === String(protocol)) return;
    sessionStorage.setItem(key, String(protocol));
    location.reload();
  } catch { /* no storage: do not risk a loop */ }
}

export function useRoom(room: RoomLink): RoomSnapshot {
  return useSyncExternalStore(room.subscribe, () => room.current);
}

// ---- From the server's message to what the screens read ----

export function seatState({ you, view, seats, log, turns, legal, why, final }: GameMessage): SeatState {
  const onTurn = view.currentPlayer === you && view.me.pendingTickets.length === 0
    && (view.phase === 'playing' || view.phase === 'finalRound');
  return {
    you,
    view,
    seats,
    log: log.map((event) => logLine(event, seats)),
    lines: view.longestLines,
    completed: view.ticketsCompleted,
    keepAtLeast: view.keepAtLeast,
    secondDraw: view.currentPlayer === you && view.drawsThisTurn > 0,
    turns,
    legal: onTurn ? legalNow(legal, view, why) : null,
    final,
  };
}

function legalNow(legal: Action[], view: GameMessage['view'], why: LegalNow['why']): LegalNow {
  const payments: Record<RouteId, Payment[]> = {};
  for (const action of legal) if (action.type === 'claimRoute') (payments[action.routeId] ??= []).push(payment(action.cards));
  const held = (p: Payment) => (p.color ? view.me.hand[p.color] : 0);
  // Best first: the fewest Wild cards, then the colour this Player holds least of, so larger sets stay in hand.
  for (const options of Object.values(payments)) options.sort((a, b) => a.wild - b.wild || held(a) - held(b));
  return {
    drawTickets: legal.some((a) => a.type === 'drawTickets'),
    deck: legal.some((a) => a.type === 'drawDeck'),
    market: view.market.map((_, index) => legal.some((a) => a.type === 'drawMarket' && a.index === index)),
    payments,
    why,
  };
}

function payment(cards: Partial<Hand>): Payment {
  const color: CardColor | null = CARD_COLORS.find((c) => cards[c]) ?? null;
  return { color, colorCount: color ? cards[color]! : 0, wild: cards.wild ?? 0, cards };
}

const cityName = new Map(US_MAP.cities.map((c) => [c.id, c.name]));
const routeName = new Map(US_MAP.routes.map((r) => [r.id, `${cityName.get(r.a)} to ${cityName.get(r.b)}`]));

function logLine(e: GameEvent, seats: SeatState['seats']): LogLine {
  const player = 'player' in e ? e.player : e.type === 'finalRoundStarted' ? e.by : null;
  const who = seats.find((s) => s.id === player)?.name ?? '';
  const text = (): string => {
    switch (e.type) {
      case 'cardDrawn': return e.from === 'deck' ? LOG.deckCard(who) : LOG.marketCard(who, e.card);
      case 'marketReset': return LOG.marketReset(DEFAULT_RULES.marketWildLimit);
      case 'routeClaimed': return LOG.claimed(who, routeName.get(e.routeId) ?? e.routeId, e.points);
      case 'ticketsDrawn': return LOG.ticketsDrawn(who, e.count);
      case 'ticketsKept': return LOG.ticketsKept(who, e.count);
      case 'finalRoundStarted': return LOG.finalRound(who, DEFAULT_RULES.finalRoundAt);
      case 'turnSkipped': return LOG.skipped(who);
      case 'gameEnded': return LOG.ended();
    }
  };
  return { player, text: text() };
}
