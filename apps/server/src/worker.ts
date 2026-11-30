// The Worker in front of the Rooms: the HTTP routes in PROTOCOL.md. Each Room
// is one RoomObject, found by its Room code.

import { NO_SUCH_ROOM, errorResponse } from './http.js';
import type { Env } from './room-object.js';
import { newRoomCode, parseRoomCode } from './room-code.js';

export { RoomObject } from './room-object.js';

const CREATE_TRIES = 5;
/** Captures any path segment as the code; parseRoomCode is the one check of its format. */
const ROOM_PATH = /^\/rooms\/(?<code>[^/]+)(?<connection>\/connection)?$/;

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

export default {
  async fetch(request, env): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    let response: Response;
    try {
      response = await route(request, env);
    } catch (e) {
      // A Durable Object call failed, for example in storage. Answer in JSON, with CORS, like every other error.
      console.error('Worker error', e);
      response = errorResponse(500, 'Something went wrong in the server. Try again.');
    }
    // A 101 WebSocket response cannot take new headers, and CORS does not apply to it.
    if (response.status === 101) return response;
    const withCors = new Response(response.body, response);
    for (const [name, value] of Object.entries(CORS)) withCors.headers.set(name, value);
    return withCors;
  },
} satisfies ExportedHandler<Env>;

async function route(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === '/rooms') {
    return request.method === 'POST' ? createRoom(env) : notAllowed();
  }
  const groups = ROOM_PATH.exec(pathname)?.groups;
  const code = groups?.code === undefined ? null : parseRoomCode(groups.code);
  if (code === null) return notFound();
  if (request.method !== 'GET') return notAllowed();
  const room = env.ROOMS.getByName(code);
  if (groups?.connection !== undefined) return room.fetch(request);
  const status = await room.status();
  return status === null ? errorResponse(404, NO_SUCH_ROOM) : Response.json({ code, status });
}

async function createRoom(env: Env): Promise<Response> {
  for (let i = 0; i < CREATE_TRIES; i++) {
    const code = newRoomCode();
    if (await env.ROOMS.getByName(code).create(code)) return Response.json({ code }, { status: 201 });
  }
  return errorResponse(503, 'Could not find a free Room code. Try again.');
}

const notFound = () => errorResponse(404, 'Not found.');
const notAllowed = () => errorResponse(405, 'Method not allowed.');
