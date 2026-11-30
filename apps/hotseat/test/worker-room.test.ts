// The Cloudflare stop-gap (issues #42, #58): a Room on the Durable Object's
// SQLite store, run here against `node:sqlite`. The Durable Object can
// hibernate between any two messages: a new Room on the same storage must go
// on as if nothing happened. Delete with apps/hotseat/worker when the Rooms
// server lands.
/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { SeatState } from '../online/protocol.js';
import { SqlStore, type Sql } from '../worker/sql-store.js';
import { last, lastLobby, lastState, leaks, Table } from './room-harness.js';

/** The `exec` of the Durable Object's SqlStorage, on an in-memory SQLite database. */
function sqlite(db = new DatabaseSync(':memory:')): Sql & { db: DatabaseSync; count(table: string): number } {
  return {
    db,
    exec(query, ...bindings) {
      const statement = db.prepare(query);
      if (/^\s*SELECT/i.test(query)) {
        const rows = statement.all(...bindings) as Record<string, unknown>[];
        return { toArray: () => rows };
      }
      statement.run(...bindings);
      return { toArray: () => [] };
    },
    count(table) {
      return Number((db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n);
    },
  };
}

describe('Cloudflare Room on SQLite', () => {
  it('plays a whole Game through the Lobby while the Durable Object hibernates and wakes', () => {
    const sql = sqlite();
    const t = new Table(new SqlStore(sql));
    const ada = t.create('Ada');
    t.join('Ben');
    t.wake(new SqlStore(sql));
    const cy = t.join('Cy');
    t.wake(new SqlStore(sql));
    t.startGame(ada);
    expect(lastState(cy)!.you).toBe('p3');
    t.playToEnd((n) => { if (n % 7 === 6) t.wake(new SqlStore(sql)); });
    expect(t.room.status).toBe('ended');
    for (const c of t.seated()) {
      expect(c.inbox.some((m) => m.type === 'error' || m.type === 'lobbyError')).toBe(false);
      for (const m of c.inbox) expect(leaks(m), `leak to ${c.name}`).toEqual([]);
      expect(lastState(c)!.final).toHaveLength(3);
    }
    // One row for the Room, one row per accepted Action.
    expect(sql.count('room')).toBe(1);
    expect(sql.count('room_actions')).toBe(t.room.current!.record.game!.actions.length);
  });

  it('wakes to the same Game state, log, and Seats, and finds each Guest by token', () => {
    const sql = sqlite();
    const t = new Table(new SqlStore(sql), 23);
    const ada = t.create('Ada');
    const ben = t.join('Ben');
    t.startGame(ada);
    for (let n = 0; n < 60; n++) t.step(n);
    const live = t.room.current!.game!;
    expect(live.record.actions.length).toBeGreaterThan(20);

    t.wake(new SqlStore(sql));
    const woken = t.room.current!.game!;
    expect(woken.host.state).toEqual(live.host.state);
    expect(woken.host.log).toEqual(live.host.log);
    expect(woken.turns).toBe(live.turns);
    t.drop(ben);
    const back = t.connect('Ben');
    t.say(back, { type: 'hello', token: t.token('Ben') });
    expect((last(back) as SeatState).view).toEqual(lastState(ben)!.view);
  });

  it('empties the Action rows for the next Game after Play again, and keeps the Lobby after a wake', () => {
    const sql = sqlite();
    const t = new Table(new SqlStore(sql));
    const ada = t.create('Ada');
    const ben = t.join('Ben');
    t.startGame(ada);
    t.playToEnd();
    expect(sql.count('room_actions')).toBeGreaterThan(0);
    t.say(ben, { type: 'again' });
    expect(sql.count('room_actions')).toBe(0);
    t.wake(new SqlStore(sql));
    expect(t.room.status).toBe('lobby');
    t.say(ben, { type: 'ready', ready: true });
    expect(lastLobby(ada)!.seats.map((s) => [s.name, s.ready])).toEqual([['Ada', true], ['Ben', true]]);
    t.say(ada, { type: 'start' });
    t.act(ben, { type: 'keepTickets', ticketIds: lastState(ben)!.view.me.pendingTickets });
    t.wake(new SqlStore(sql));
    expect(t.room.current!.record.game!.actions).toHaveLength(1);
    expect(t.room.current!.record.gamesPlayed).toBe(2);
  });

  it('stores nothing for a Room code with no Room', () => {
    const sql = sqlite();
    const t = new Table(new SqlStore(sql));
    const c = t.connect('Lost');
    t.say(c, { type: 'hello' });
    t.room.changed([]);
    expect(c.inbox).toEqual([{ type: 'gone', reason: 'noRoom' }]);
    expect(sql.db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table'").get()).toEqual({ n: 0 });
  });
});
