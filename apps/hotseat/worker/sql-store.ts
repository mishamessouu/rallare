// STOP-GAP (issues #42, #58): the Room record in a Durable Object's SQLite
// storage. This file has no Cloudflare types, so vitest runs it in Node
// against `node:sqlite`. Delete this folder when the Rooms server
// (apps/server, #8 #20 #21) lands.
import type { RoomRecord, RoomStore } from '../online/rooms.js';

/** The part of the Durable Object's `SqlStorage` this store uses. */
export interface Sql {
  exec(query: string, ...bindings: (string | number | null)[]): { toArray(): Record<string, unknown>[] };
}

/**
 * One row for the Room (its Guests and the Game setup), one row per accepted
 * Action of the current Game. A Lobby change rewrites the Room row; an
 * accepted Action adds only its own row. A new Game empties the Action rows.
 * Tables appear only when a Room is created, so a request with an unknown
 * Room code stores nothing.
 */
export class SqlStore implements RoomStore {
  private head: string | null = null;
  private gameId: string | null = null;
  private stored = 0;
  private ready = false;

  constructor(private readonly sql: Sql) {}

  load(): RoomRecord | null {
    let row: Record<string, unknown> | undefined;
    try {
      row = this.sql.exec('SELECT record FROM room WHERE id = 0').toArray()[0];
    } catch {
      return null; // No tables yet: no Room.
    }
    if (!row) return null;
    this.ready = true;
    this.head = String(row.record);
    const record = JSON.parse(this.head) as RoomRecord;
    if (record.game) {
      record.game.actions = this.sql.exec('SELECT entry FROM room_actions ORDER BY seq').toArray()
        .map((a) => JSON.parse(String(a.entry)) as NonNullable<RoomRecord['game']>['actions'][number]);
    }
    this.gameId = record.game?.id ?? null;
    this.stored = record.game?.actions.length ?? 0;
    return record;
  }

  save(record: RoomRecord): void {
    if (!this.ready) {
      this.sql.exec('CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY, record TEXT NOT NULL)');
      this.sql.exec('CREATE TABLE IF NOT EXISTS room_actions (seq INTEGER PRIMARY KEY, entry TEXT NOT NULL)');
      this.ready = true;
    }
    const head = JSON.stringify({ ...record, game: record.game ? { ...record.game, actions: [] } : null });
    if (head !== this.head) {
      this.sql.exec('INSERT OR REPLACE INTO room (id, record) VALUES (0, ?)', head);
      this.head = head;
    }
    const gameId = record.game?.id ?? null;
    if (gameId !== this.gameId) {
      this.sql.exec('DELETE FROM room_actions');
      this.gameId = gameId;
      this.stored = 0;
    }
    const actions = record.game?.actions ?? [];
    for (; this.stored < actions.length; this.stored++) {
      this.sql.exec('INSERT INTO room_actions (seq, entry) VALUES (?, ?)', this.stored, JSON.stringify(actions[this.stored]));
    }
  }
}
