// STOP-GAP (issue #42): one Node process for tonight's online playtest. It
// serves the built hot-seat pages and a WebSocket endpoint on the same port,
// so it works behind any HTTPS tunnel with no extra setup. Delete this folder
// when the Rooms server (apps/server, #8 #20 #21) lands.
//
// Env: PORT (default 8122), HOST (default 127.0.0.1), DATA_DIR (default
// ~/.local/share/rallare-online/games), STATIC_DIR (default: the built dist/),
// CLIENT_DIR (default: the built 3D Board, apps/client/dist/).
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { US_MAP } from '@rallare/maps';
import { Games, MAX_GAMES, MAX_MESSAGE, type GameRecord } from './games.js';

const PORT = Number(process.env.PORT ?? 8122);
const HOST = process.env.HOST ?? '127.0.0.1';
const DATA_DIR = resolve(process.env.DATA_DIR ?? join(homedir(), '.local/share/rallare-online/games'));
const STATIC_DIR = resolve(process.env.STATIC_DIR ?? fileURLToPath(new URL('..', import.meta.url)));
// The 3D Board (apps/client) builds board.html and board-assets/ on its own.
const CLIENT_DIR = resolve(process.env.CLIENT_DIR ?? fileURLToPath(new URL('../../../client/dist', import.meta.url)));
const HEARTBEAT_MS = 25_000;
const MAX_BODY = 4096;

mkdirSync(DATA_DIR, { recursive: true });

function save(record: GameRecord): void {
  const file = join(DATA_DIR, `${record.id}.json`);
  writeFileSync(`${file}.tmp`, JSON.stringify(record));
  renameSync(`${file}.tmp`, file);
}

const games = new Games(US_MAP, { save });

// Restore the newest Games from their Game records.
const records: GameRecord[] = [];
for (const name of readdirSync(DATA_DIR).filter((n) => n.endsWith('.json'))) {
  try {
    records.push(JSON.parse(readFileSync(join(DATA_DIR, name), 'utf8')) as GameRecord);
  } catch (e) {
    console.error(`skip ${name}: ${(e as Error).message}`);
  }
}
records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
for (const record of records.slice(0, MAX_GAMES)) {
  try {
    games.restore(record);
  } catch (e) {
    console.error(`skip Game ${record.id}: ${(e as Error).message}`);
  }
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon',
};

function sendFile(res: ServerResponse, relative: string, dir = STATIC_DIR): void {
  const file = normalize(join(dir, relative));
  if (!file.startsWith(dir + sep) || file.startsWith(join(dir, 'server') + sep)) return notFound(res);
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
  if (req.method === 'GET' && url.pathname === '/play') return sendFile(res, 'play.html');
  if (req.method === 'GET' && url.pathname === '/board') return sendFile(res, 'board.html', CLIENT_DIR);
  if (req.method === 'GET' && url.pathname.startsWith('/board-assets/')) return sendFile(res, decodeURIComponent(url.pathname.slice(1)), CLIENT_DIR);
  if (req.method === 'GET' && url.pathname.startsWith('/assets/')) return sendFile(res, decodeURIComponent(url.pathname.slice(1)));
  if (req.method === 'GET' && url.pathname === '/healthz') return json(res, 200, { ok: true, games: games.size });
  if (req.method === 'POST' && url.pathname === '/api/games') {
    const text = await readBody(req);
    let body: unknown = null;
    try { body = text === null ? null : JSON.parse(text); } catch { /* bad JSON: answered below */ }
    if (body === null) return json(res, 400, { error: 'Send the Seats as JSON.' });
    const game = games.create(body);
    if ('error' in game) return json(res, 400, game);
    console.log(`created Game ${game.record.id} with ${game.record.seats.length} Seats`);
    return json(res, 201, game.links());
  }
  if (req.method === 'GET' && url.pathname === '/api/host') {
    const game = games.byHost(url.searchParams.get('token') ?? '');
    return game ? json(res, 200, game.links()) : json(res, 404, { error: 'No such Game.' });
  }
  notFound(res);
});

const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE });
const alive = new WeakMap<WebSocket, boolean>();

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const token = url.searchParams.get('seat') ?? '';
  if (url.pathname !== '/ws' || !games.bySeat(token)) {
    socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    alive.set(ws, true);
    ws.on('pong', () => alive.set(ws, true));
    const connection = games.connect(token, (text) => { if (ws.readyState === ws.OPEN) ws.send(text); });
    if (!connection) { ws.close(4004, 'no such Seat'); return; }
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      // One bad message must never stop the server for every other Game.
      try { games.receive(connection, data.toString()); } catch (e) { console.error(`Game ${connection.game.record.id}: ${(e as Error).stack}`); }
    });
    ws.on('close', () => { try { games.disconnect(connection); } catch (e) { console.error((e as Error).stack); } });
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
  console.log(`rallare online (stop-gap, #42): http://${HOST}:${PORT}  data ${DATA_DIR}  restored ${games.size} Games`);
  if (!existsSync(join(CLIENT_DIR, 'board.html'))) console.log(`no 3D Board in ${CLIENT_DIR}: run npm run build -w apps/client. The Host page then links to the 2D board.`);
});

function stop(): void {
  clearInterval(heartbeat);
  for (const ws of wss.clients) ws.terminate();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
