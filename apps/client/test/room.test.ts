// What the page does with its Connection when people click twice, drop off, or
// stay away. The WebSocket is a stand-in; whole Games over real ones are in
// apps/server/test/full-game.test.ts.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { US_MAP } from '@rallare/maps';
import type { GameMessage, ServerMessage } from '../../server/src/protocol.js';
import { Room } from '../../server/src/room.js';
import { createRoom, RoomClient } from '../src/room.js';

class FakeSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static last: FakeSocket;
  readyState = 1;
  /** The network swallows everything, and nobody hears about it. */
  dead = false;
  sent: { type: string }[] = [];
  onopen?: () => void;
  onmessage?: (e: { data: string }) => void;
  onclose?: () => void;
  constructor() { FakeSocket.last = this; }
  send(text: string) {
    this.sent.push(JSON.parse(text) as { type: string });
    if (text === '{"type":"ping"}' && !this.dead) setTimeout(() => this.get({ type: 'pong' }), 10);
  }
  close() {}
  get(message: ServerMessage | { type: 'pong' }) { this.onmessage?.({ data: JSON.stringify(message) }); }
  count(type: string) { return this.sent.filter((m) => m.type === type).length; }
}

/** A real Room with Ada and Bo in a Game, and Ada's page on a stand-in Connection. */
function adasPage() {
  let ids = 0;
  const server = Room.create('KXMRT', { map: US_MAP, newId: () => `g${++ids}`, newToken: () => `t${ids}`, newSeed: () => 7 });
  server.addFirst('Ada');
  server.receive(null, { type: 'hello', token: 't1' });
  server.receive(null, { type: 'join', name: 'Bo' });
  server.receive('g2', { type: 'ready', ready: true });
  server.receive('g1', { type: 'start' });
  const page = new RoomClient('KXMRT');
  page.connect();
  FakeSocket.last.onopen!();
  /** Sends Ada her Game as the Room sees it now. */
  const show = () => {
    const { out } = server.receive(null, { type: 'hello', token: 't1' });
    FakeSocket.last.get(out.find((o) => o.message.type === 'game')!.message);
  };
  show();
  return { server, page, show };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('location', new URL('http://localhost/r/KXMRT'));
  vi.stubGlobal('localStorage', undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('sends one Action for a double-click, and the next one after the answer', () => {
  const { page, show } = adasPage();
  page.send({ type: 'drawDeck' });
  page.send({ type: 'drawDeck' });
  expect(FakeSocket.last.count('action')).toBe(1);
  show();
  page.send({ type: 'drawDeck' });
  expect(FakeSocket.last.count('action')).toBe(2);
});

it('says "not connected" only until the Connection is back', () => {
  const { page, show } = adasPage();
  FakeSocket.last.onclose!();
  page.send({ type: 'drawDeck' });
  expect(page.current.problem).toBe('notConnected');
  vi.advanceTimersByTime(1000);
  FakeSocket.last.onopen!();
  show();
  expect(page.current.problem).toBeNull();
  page.send({ type: 'drawDeck' });
  expect(FakeSocket.last.count('action')).toBe(1);
});

it('may end the Game once a Player has been away for a minute, and not when they come back', () => {
  const { server, page, show } = adasPage();
  server.disconnect('g2');
  show();
  vi.advanceTimersByTime(40_000);
  expect(page.current.state!.canEnd).toBe(false);
  vi.advanceTimersByTime(40_000);
  expect(page.current.state!.canEnd).toBe(true);
  server.receive(null, { type: 'hello', token: 't2' });
  show();
  expect(page.current.state!.canEnd).toBe(false);
});

it('asks the Room to look for dead Connections after a quiet minute', () => {
  adasPage();
  vi.advanceTimersByTime(40_000);
  expect(FakeSocket.last.count('check')).toBe(0);
  vi.advanceTimersByTime(30_000);
  expect(FakeSocket.last.count('check')).toBe(1);
});

it('finds a dead Connection within seconds of a click, and says that the click did not arrive', () => {
  const { page } = adasPage();
  FakeSocket.last.dead = true;
  page.send({ type: 'drawDeck' });
  vi.advanceTimersByTime(5000);
  expect(page.current.online).toBe(false);
  expect(page.current.problem).toBe('notConnected');
});

it('gives up a try to connect that never gets an answer, and starts a new one at once when the network is back', () => {
  const listeners: Record<string, () => void> = {};
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => {} });
  vi.stubGlobal('window', { addEventListener: (type: string, run: () => void) => { listeners[type] = run; } });
  const page = new RoomClient('KXMRT');
  page.connect();
  const hanging = FakeSocket.last;
  hanging.readyState = FakeSocket.CONNECTING;
  vi.advanceTimersByTime(12_000);
  const second = FakeSocket.last;
  expect(second).not.toBe(hanging);
  second.readyState = FakeSocket.CONNECTING;
  listeners.online!();
  expect(FakeSocket.last).not.toBe(second);
  second.onclose!();
  FakeSocket.last.onopen!();
  expect(page.current.online).toBe(true);
});

it('keeps the Final scores until the Room is back in the Lobby', () => {
  const { server, page } = adasPage();
  const game = server.receive(null, { type: 'hello', token: 't1' }).out.find((o) => o.message.type === 'game')!.message as GameMessage;
  FakeSocket.last.get({ ...game, final: [] });
  const { state } = page.current;
  FakeSocket.last.readyState = 3;
  page.playAgain();
  expect(page.current.state).toBe(state);
  FakeSocket.last.readyState = 1;
  page.playAgain();
  expect(FakeSocket.last.count('again')).toBe(1);
  expect(page.current.state).toBe(state);
  server.disconnect('g2');
  const { out } = server.receive('g1', { type: 'again' });
  FakeSocket.last.get(out[0]!.message);
  expect(page.current.state).toBeNull();
  expect(page.current.lobby).not.toBeNull();
});

it('says whether an Action went out', () => {
  const { page } = adasPage();
  expect(page.send({ type: 'drawDeck' })).toBe(true);
  expect(page.send({ type: 'drawDeck' })).toBe(false);
});

/** A Room with only Ada, and one page of a person who opened the Join link. `tell` is what the Room says to somebody who has not joined. */
function joinLink() {
  let ids = 0;
  const token = () => String(ids).repeat(32);
  const server = Room.create('KXMRT', { map: US_MAP, newId: () => `g${++ids}`, newToken: token, newSeed: () => 7 });
  server.addFirst('Ada');
  const lobby = () => server.receive(null, { type: 'hello' }).out[1]!.message;
  const open = () => {
    const page = new RoomClient('KXMRT');
    page.connect();
    const socket = FakeSocket.last;
    socket.onopen!();
    socket.get(lobby());
    return { page, socket };
  };
  return { server, lobby, open };
}
function browserStorage() {
  const stored = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => { stored.set(key, value); },
    removeItem: (key: string) => { stored.delete(key); },
  });
  return stored;
}

it('sends one join for a double-click, and another one after a refusal', () => {
  const { page, socket } = joinLink().open();
  page.sendLobby({ type: 'join', name: 'Bo' });
  page.sendLobby({ type: 'join', name: 'Bo' });
  expect(socket.count('join')).toBe(1);
  socket.get({ type: 'lobbyError', code: 'badName' });
  page.sendLobby({ type: 'join', name: 'Bo' });
  expect(socket.count('join')).toBe(2);
});

it('leaves the Guest token of another tab alone', () => {
  const stored = browserStorage();
  const { server, lobby, open } = joinLink();
  const one = open();
  const two = open();
  for (const { message } of server.receive(null, { type: 'join', name: 'Bo' }).out.slice(0, 1)) one.socket.get(message);
  two.socket.get(lobby());
  expect(stored.get('rallare:guest:KXMRT')).toBe('2'.repeat(32));
});

it('forgets a Guest token that the Room does not know', () => {
  const stored = browserStorage();
  stored.set('rallare:guest:KXMRT', 'f'.repeat(32));
  joinLink().open();
  expect(stored.has('rallare:guest:KXMRT')).toBe(false);
});

it('knows its own Room when the browser keeps nothing', async () => {
  const token = 'a'.repeat(32);
  vi.stubGlobal('fetch', async () => Response.json({ code: 'BLCKD', token }));
  expect(await createRoom('Eva')).toEqual({ code: 'BLCKD' });
  new RoomClient('BLCKD').connect();
  FakeSocket.last.onopen!();
  expect(FakeSocket.last.sent[0]).toEqual({ type: 'hello', token });
});
