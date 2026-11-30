// STOP-GAP (issues #42, #58): one Node process for the online playtests. It
// serves the built hot-seat pages and a WebSocket endpoint on the same port,
// so it works behind any HTTPS tunnel with no extra setup. Delete this folder
// when the Rooms server (apps/server, #8 #20 #21) lands.
//
// Env: PORT (default 8122), HOST (default 127.0.0.1), DATA_DIR (default
// ~/.local/share/rallare-online/rooms), STATIC_DIR (default: the built dist/).
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { MAX_MESSAGE } from './games.js';
import { parseRoomCode, Rooms, type RoomRecord } from './rooms.js';

const PORT = Number(process.env.PORT ?? 8122);
const HOST = process.env.HOST ?? '127.0.0.1';
const DATA_DIR = resolve(process.env.DATA_DIR ?? join(homedir(), '.local/share/rallare-online/rooms'));
const STATIC_DIR = resolve(process.env.STATIC_DIR ?? fileURLToPath(new URL('..', import.meta.url)));
const BOARD_DIR = resolve(process.env.BOARD_DIR ?? fileURLToPath(new URL('../../../client/dist', import.meta.url)));
const HEARTBEAT_MS = 25_000;
const MAX_BODY = 4096;

mkdirSync(DATA_DIR, { recursive: true });

/** One JSON file per Room, named by its Room code, written after every change. */
function save(record: RoomRecord): void {
  const file = join(DATA_DIR, `${record.code}.json`);
  writeFileSync(`${file}.tmp`, JSON.stringify(record));
  renameSync(`${file}.tmp`, file);
}

function load(code: string): RoomRecord | null {
  try {
    return JSON.parse(readFileSync(join(DATA_DIR, `${code}.json`), 'utf8')) as RoomRecord;
  } catch {
    return null;
  }
}

const rooms = new Rooms({ save, load });

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon',
};

function sendFile(res: ServerResponse, relative: string, baseDir = STATIC_DIR): void {
  const file = normalize(join(baseDir, relative));
  if (!file.startsWith(baseDir + sep) || (baseDir === STATIC_DIR && file.startsWith(join(STATIC_DIR, 'server') + sep))) return notFound(res);
  try {
    const body = readFileSync(file);
    const html = extname(file) === '.html';
    res.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'cache-control': html ? 'no-store' : 'public, max-age=3600',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    });
    res.end(body);
  } catch {
    notFound(res);
  }
}

function has3dBoard(): boolean {
  return existsSync(join(BOARD_DIR, 'board.html'));
}

function notFound(res: ServerResponse): void {
  res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((done) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) { done(null); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => done(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => done(null));
  });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/') return sendFile(res, 'online.html');
  // The Room page: 3D Claytable board by default when built, 2D fallback otherwise.
  if (req.method === 'GET' && /^\/r\/[^/]+$/.test(url.pathname)) {
    if (url.searchParams.get('view') !== '2d' && has3dBoard()) return sendFile(res, 'board.html', BOARD_DIR);
    return sendFile(res, 'play.html');
  }
  if (req.method === 'GET' && /^\/r2d\/[^/]+$/.test(url.pathname)) return sendFile(res, 'play.html');
  if (req.method === 'GET' && url.pathname === '/board') return sendFile(res, 'board.html', BOARD_DIR);
  if (req.method === 'GET' && url.pathname.startsWith('/board-assets/')) return sendFile(res, decodeURIComponent(url.pathname.slice(1)), BOARD_DIR);
  if (req.method === 'GET' && (url.pathname === '/tutorial' || url.pathname === '/tutorial.html')) return sendFile(res, 'tutorial.html');
  if (req.method === 'GET' && url.pathname.startsWith('/assets/')) return sendFile(res, decodeURIComponent(url.pathname.slice(1)));
  if (req.method === 'GET' && url.pathname === '/healthz') return json(res, 200, { ok: true, rooms: rooms.size });
  if (req.method === 'POST' && url.pathname === '/api/rooms') {
    const text = await readBody(req);
    let body: unknown = null;
    try { body = text === null ? null : JSON.parse(text); } catch { /* bad JSON: answered below */ }
    if (body === null) return json(res, 400, { error: 'badName' });
    const created = rooms.create(body);
    if ('error' in created) return json(res, created.error === 'tooManyRooms' ? 503 : 400, created);
    console.log(`created Room ${created.code}`);
    return json(res, 201, created);
  }
  notFound(res);
});

const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE });
const alive = new WeakMap<WebSocket, boolean>();
const GONE_NO_ROOM = JSON.stringify({ type: 'gone', reason: 'noRoom' });

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const code = parseRoomCode(url.searchParams.get('room') ?? '');
  if (url.pathname !== '/ws' || !code) {
    socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    alive.set(ws, true);
    ws.on('pong', () => alive.set(ws, true));
    let connection;
    try {
      connection = rooms.open(code, (text) => { if (ws.readyState === ws.OPEN) ws.send(text); }, () => ws.close(4000, 'gone'));
    } catch (e) {
      console.error(`Room ${code}: ${(e as Error).stack}`);
    }
    if (!connection) { ws.send(GONE_NO_ROOM); ws.close(4004, 'no such Room'); return; }
    const c = connection;
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      // One bad message must never stop the server for every other Room.
      try { rooms.receive(c, data.toString()); } catch (e) { console.error(`Room ${code}: ${(e as Error).stack}`); }
    });
    ws.on('close', () => { try { rooms.closed(c); } catch (e) { console.error((e as Error).stack); } });
    ws.on('error', () => ws.terminate());
  });
});

// Ping every Connection so tunnels keep idle WebSockets open, and drop the dead ones.
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (alive.get(ws) === false) { ws.terminate(); continue; }
    alive.set(ws, false);
    ws.ping();
  }
}, HEARTBEAT_MS);

server.listen(PORT, HOST, () => {
  console.log(`rallare online (stop-gap, #42 #58): http://${HOST}:${PORT}  data ${DATA_DIR}`);
});

function stop(): void {
  clearInterval(heartbeat);
  for (const ws of wss.clients) ws.terminate();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
