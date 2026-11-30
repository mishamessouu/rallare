// STOP-GAP (issues #42, #58): the online mode on Cloudflare Workers, so friends
// can play from a public workers.dev address. Static Assets serve the built
// pages. One Durable Object per Room, named by its Room code, holds the Room
// record in its SQLite storage and the Guests' WebSockets through the
// Hibernation API. The Room logic is in `../online/rooms.ts`, shared with the
// Node stop-gap server. Delete this folder when the Rooms server (apps/server,
// #8 #20 #21) lands.
import { DurableObject } from 'cloudflare:workers';
import type { Created } from '../online/protocol.js';
import { newRoomCode, parseRoomCode, Room, type CreateError, type RoomConnection } from '../online/rooms.js';
import { SqlStore, type Sql } from './sql-store.js';

export interface Env {
  GAMES: DurableObjectNamespace<GameRoom>;
  ASSETS: Fetcher;
}

const MAX_BODY = 4096;
/** The client sends this text to keep the WebSocket open. The runtime answers it without waking the Durable Object. */
const PING = 'ping';
const PONG = 'pong';

/** What a WebSocket remembers through hibernation: whether the page said hello, and the Guest it speaks for. */
interface Attachment {
  hello: boolean;
  guest: string | null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    // The front page creates a Room. `/r/<Room code>` serves the 3D Board when bundled, falling back to 2D `/play`.
    if (request.method === 'GET' && path === '/') return env.ASSETS.fetch(new Request(new URL('/online', url), request));
    if (request.method === 'GET' && /^\/r\/[^/]+$/.test(path)) {
      if (url.searchParams.get('view') !== '2d') {
        const res = await env.ASSETS.fetch(new Request(new URL('/board', url), request));
        if (res.ok) return res;
      }
      return env.ASSETS.fetch(new Request(new URL('/play', url), request));
    }
    if (request.method === 'GET' && /^\/r2d\/[^/]+$/.test(path)) return env.ASSETS.fetch(new Request(new URL('/play', url), request));
    if (request.method === 'GET' && path === '/healthz') return json(200, { ok: true });
    if (request.method === 'POST' && path === '/api/rooms') {
      const text = await readCapped(request, MAX_BODY);
      let body: unknown = null;
      try { body = text === null ? null : JSON.parse(text); } catch { /* bad JSON: answered below */ }
      if (body === null) return json(400, { error: 'badName' });
      // A new Room code names a new Durable Object. Try again on the rare clash with a Room that exists.
      for (let i = 0; i < 5; i++) {
        const code = newRoomCode();
        const result = await room(env, code).create(code, body);
        if ('error' in result && result.error === 'roomExists') continue;
        return 'error' in result ? json(400, result) : json(201, result);
      }
      return json(503, { error: 'tooManyRooms' });
    }
    if (path === '/ws') {
      const code = parseRoomCode(url.searchParams.get('room') ?? '');
      if (!code) return new Response('Not found', { status: 404 });
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      return room(env, code).fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

function room(env: Env, code: string): DurableObjectStub<GameRoom> {
  return env.GAMES.get(env.GAMES.idFromName(code));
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

type Open = RoomConnection & { readonly ws: WebSocket; readonly was: Attachment };

/** One Room. Its name is the Room code, so the Worker finds it from the Join link. The class keeps its first name, so no migration is needed. */
export class GameRoom extends DurableObject<Env> {
  private readonly room: Room;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    this.room = new Room(new SqlStore(ctx.storage.sql as unknown as Sql));
  }

  create(code: string, input: unknown): Created | CreateError {
    return this.room.create(code, input);
  }

  /** A Room page opens its WebSocket here. The page says `hello` next, with its Guest token if it has one. */
  override async fetch(): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ hello: false, guest: null } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') return;
    const open = this.open();
    const from = open.find((c) => c.ws === ws);
    if (!from) return;
    // One bad message must never break the Room for the other Guests.
    try { this.room.receive(from, open, message); } catch (e) { console.error(`receive: ${(e as Error).stack}`); }
    for (const c of open) {
      if (c.guest === c.was.guest && c.hello === c.was.hello) continue;
      try { c.ws.serializeAttachment({ hello: c.hello, guest: c.guest } satisfies Attachment); } catch { /* closed meanwhile */ }
    }
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    // Answer the Close frame. 1005 and 1006 are never sent on the wire.
    try { if (code === 1005 || code === 1006) ws.close(); else ws.close(code, reason); } catch { /* already closed */ }
    this.changed(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    this.changed(ws);
  }

  private changed(closing: WebSocket): void {
    try { this.room.changed(this.open(closing)); } catch (e) { console.error(`changed: ${(e as Error).stack}`); }
  }

  /** Every open Connection, except one that is closing now. */
  private open(except?: WebSocket): Open[] {
    const out: Open[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except || ws.readyState === WebSocket.CLOSING || ws.readyState === WebSocket.CLOSED) continue;
      const was = (ws.deserializeAttachment() as Attachment | null) ?? { hello: false, guest: null };
      out.push({
        ws,
        was,
        hello: was.hello,
        guest: was.guest,
        send: (text) => { try { ws.send(text); } catch { /* the WebSocket closed meanwhile */ } },
        close: () => { try { ws.close(4000, 'gone'); } catch { /* already closed */ } },
      });
    }
    return out;
  }
}
