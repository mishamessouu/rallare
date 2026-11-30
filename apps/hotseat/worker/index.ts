// STOP-GAP (issue #42): the online mode on Cloudflare Workers, so friends can
// play from a public workers.dev address. Static Assets serve the built pages.
// One Durable Object per Game holds the Game record in its SQLite storage and
// the Seats' WebSockets through the Hibernation API. The Game logic is in
// `room.ts` and `../online/games.ts`, shared with the Node stop-gap server.
// Delete this folder when the Rooms server (apps/server, #8 #20 #21) lands.
import { DurableObject } from 'cloudflare:workers';
import type { GameRecord } from '../online/games.js';
import type { HostLinks } from '../online/protocol.js';
import { gameIdOf, randomHex, Room, type SeatConnection, type RoomStore } from './room.js';

export interface Env {
  GAMES: DurableObjectNamespace<GameRoom>;
  ASSETS: Fetcher;
}

const MAX_BODY = 4096;
/** The client sends this text to keep the WebSocket open. The runtime answers it without waking the Durable Object. */
const PING = 'ping';
const PONG = 'pong';

interface Attachment {
  player: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    // The Host page is the front page, as on the Node server. `/play` is the Seat page, from Static Assets.
    if (request.method === 'GET' && path === '/') return env.ASSETS.fetch(new Request(new URL('/online', url), request));
    if (request.method === 'GET' && path === '/healthz') return json(200, { ok: true });
    if (request.method === 'POST' && path === '/api/games') {
      const text = await readCapped(request, MAX_BODY);
      let body: unknown = null;
      try { body = text === null ? null : JSON.parse(text); } catch { /* bad JSON: answered below */ }
      if (body === null) return json(400, { error: 'Send the Seats as JSON.' });
      const id = randomHex(8);
      const result = await room(env, id).create(id, body);
      return 'error' in result ? json(400, result) : json(201, result);
    }
    if (request.method === 'GET' && path === '/api/host') {
      const token = url.searchParams.get('token') ?? '';
      const id = gameIdOf(token);
      const links = id ? await room(env, id).links(token) : null;
      return links ? json(200, links) : json(404, { error: 'No such Game.' });
    }
    if (path === '/ws') {
      const id = gameIdOf(url.searchParams.get('seat') ?? '');
      if (!id) return new Response('Not found', { status: 404 });
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      return room(env, id).fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

function room(env: Env, id: string): DurableObjectStub<GameRoom> {
  return env.GAMES.get(env.GAMES.idFromName(id));
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}

/** The request body as text, or null when it is longer than `max` bytes. Stops reading at the cap. */
async function readCapped(request: Request, max: number): Promise<string | null> {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.byteLength; }
  return new TextDecoder().decode(all);
}

/** One Game. Its name is the Game id, so the Worker finds it from any Seat or Host token. */
export class GameRoom extends DurableObject<Env> {
  private readonly room: Room;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    this.room = new Room(new SqlStore(ctx.storage.sql));
  }

  create(id: string, input: unknown): HostLinks | { error: string } {
    return this.room.create(id, input);
  }

  links(hostToken: string): HostLinks | null {
    return this.room.links(hostToken, this.open());
  }

  /** A Seat link opens its WebSocket here. */
  override async fetch(request: Request): Promise<Response> {
    const token = new URL(request.url).searchParams.get('seat') ?? '';
    const player = this.room.seat(token);
    if (!player) return new Response('Not found', { status: 404 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ player } satisfies Attachment);
    this.room.changed(this.open());
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') return;
    const from = connection(ws);
    if (!from) return;
    // One bad message must never break the Game for the other Seats.
    try { this.room.receive(from, this.open(), message); } catch (e) { console.error(`receive: ${(e as Error).stack}`); }
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    // Answer the Close frame. 1005 and 1006 are never sent on the wire.
    try { if (code === 1005 || code === 1006) ws.close(); else ws.close(code, reason); } catch { /* already closed */ }
    this.room.changed(this.open(ws));
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    this.room.changed(this.open(ws));
  }

  /** Every open Seat Connection, except one that is closing now. */
  private open(except?: WebSocket): SeatConnection[] {
    const out: SeatConnection[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except || ws.readyState === WebSocket.CLOSING || ws.readyState === WebSocket.CLOSED) continue;
      const s = connection(ws);
      if (s) out.push(s);
    }
    return out;
  }
}

function connection(ws: WebSocket): SeatConnection | null {
  const attachment = ws.deserializeAttachment() as Attachment | null;
  if (!attachment) return null;
  return {
    player: attachment.player,
    send: (text) => { try { ws.send(text); } catch { /* the WebSocket closed meanwhile */ } },
  };
}

/**
 * The Game record in the Durable Object's SQLite storage: one row for the
 * Game, one row per accepted Action. A write after every accepted Action adds
 * only the new Actions. Tables appear only when a Game is created, so a
 * request with an unknown Game id stores nothing.
 */
class SqlStore implements RoomStore {
  private stored = -1;

  constructor(private readonly sql: SqlStorage) {}

  load(): GameRecord | null {
    let row: { record: string } | undefined;
    try {
      row = this.sql.exec<{ record: string }>('SELECT record FROM game WHERE id = 0').toArray()[0];
    } catch {
      return null; // No tables yet: an empty Room.
    }
    if (!row) return null;
    const record = JSON.parse(row.record) as GameRecord;
    record.actions = this.sql.exec<{ entry: string }>('SELECT entry FROM actions ORDER BY seq').toArray()
      .map((a) => JSON.parse(a.entry) as GameRecord['actions'][number]);
    this.stored = record.actions.length;
    return record;
  }

  save(record: GameRecord): void {
    if (this.stored < 0) {
      this.sql.exec('CREATE TABLE IF NOT EXISTS game (id INTEGER PRIMARY KEY, record TEXT NOT NULL)');
      this.sql.exec('CREATE TABLE IF NOT EXISTS actions (seq INTEGER PRIMARY KEY, entry TEXT NOT NULL)');
      this.sql.exec('INSERT INTO game (id, record) VALUES (0, ?)', JSON.stringify({ ...record, actions: [] }));
      this.stored = 0;
    }
    for (; this.stored < record.actions.length; this.stored++) {
      this.sql.exec('INSERT INTO actions (seq, entry) VALUES (?, ?)', this.stored, JSON.stringify(record.actions[this.stored]));
    }
  }
}
