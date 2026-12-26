// What the page does with its Connection when people click twice, drop off, or
// stay away. The WebSocket is a stand-in; whole Games over real ones are in
// apps/server/test/full-game.test.ts.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { US_MAP } from '@rallare/maps';
import type { ServerMessage } from '../../server/src/protocol.js';
import { Room } from '../../server/src/room.js';
import { RoomClient } from '../src/room.js';

class FakeSocket {
  static readonly OPEN = 1;
  static last: FakeSocket;
  readyState = 1;
  sent: { type: string }[] = [];
  onopen?: () => void;
  onmessage?: (e: { data: string }) => void;
  onclose?: () => void;
  constructor() { FakeSocket.last = this; }
  send(text: string) {
    this.sent.push(JSON.parse(text) as { type: string });
    if (text === '{"type":"ping"}') setTimeout(() => this.get({ type: 'pong' }), 10);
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
