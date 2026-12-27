// The Worker in front of the Rooms: the two HTTP routes in PROTOCOL.md. Each
// Room is one RoomObject, found by its Room code. Cloudflare serves the files
// of the built client without this Worker, which gets only what is no file.
import type { HttpError } from './protocol.js';
import { newRoomCode, parseRoomCode } from './room-code.js';
import { goneResponse, type Env } from './room-object.js';

export { RoomObject } from './room-object.js';

const CREATE_TRIES = 5;
const BODY_MAX = 1024;

export default {
  async fetch(request, env): Promise<Response> {
    try {
      return await route(request, env);
    } catch (e) {
      console.error('Worker error', e);
      return refuse(500, 'serverError');
    }
  },
} satisfies ExportedHandler<Env>;

async function route(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);
  const address = request.headers.get('CF-Connecting-IP') ?? 'unknown';

  if (pathname === '/rooms' && request.method === 'POST') {
    if (!(await env.CREATE_LIMIT.limit({ key: address })).success) return refuse(429, 'busy');
    return createRoom(await nameIn(request), env);
  }

  if (!pathname.startsWith('/rooms')) {
    // A page address gets the one page. A missing file is a 404, so no browser keeps the page in its place.
    return /\.\w+$/.test(pathname) ? new Response('Not found', { status: 404 }) : env.ASSETS.fetch(new URL('/', request.url));
  }

  const code = /^\/rooms\/([^/]+)\/connection$/.exec(pathname)?.[1];
  if (code === undefined || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return refuse(404, 'notFound');
  if (!(await env.CONNECT_LIMIT.limit({ key: address })).success) return refuse(429, 'busy');
  const roomCode = parseRoomCode(code);
  return roomCode ? env.ROOMS.getByName(roomCode).fetch(request) : goneResponse();
}

async function createRoom(name: string, env: Env): Promise<Response> {
  for (let i = 0; i < CREATE_TRIES; i++) {
    const code = newRoomCode();
    const created = await env.ROOMS.getByName(code).create(code, name);
    if (created === 'badName') return refuse(400, 'badName');
    if (created !== 'taken') return Response.json(created, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  }
  return refuse(503, 'busy');
}

/** The name in the body, or '' (which is a bad name) when there is none. */
async function nameIn(request: Request): Promise<string> {
  if (!(Number(request.headers.get('Content-Length') ?? Infinity) <= BODY_MAX)) return '';
  const body = await request.json().catch(() => null) as { name?: unknown } | null;
  return typeof body?.name === 'string' ? body.name : '';
}

const refuse = (status: number, error: HttpError['error']) => Response.json({ error } satisfies HttpError, { status });
