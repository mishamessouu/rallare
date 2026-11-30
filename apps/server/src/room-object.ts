// One Durable Object per Room (ADR-0005). It stores RoomState, owns the Room's
// Connections, and passes messages between them and Room (room.ts), which holds
// every rule of the Room. Each Connection is a WebSocket on the Hibernation
// API, so the object can sleep while Connections stay open; a Connection's
// attachment keeps which Guest said hello on it.

import { DurableObject } from 'cloudflare:workers';
import { NO_SUCH_ROOM, errorResponse } from './http.js';
import { PING, PONG, errorMessage, parseClientMessage, type ErrorReason, type GuestId, type RoomCode, type RoomStatus, type ServerMessage } from './protocol.js';
import { stubMap, stubRules } from './stub-rules.js';
import { Room, newRoomState, type Outgoing, type RoomDeps, type RoomState } from './room.js';

export interface Env {
  ROOMS: DurableObjectNamespace<RoomObject>;
}

interface Attachment {
  guestId: GuestId | null;
}

const STORAGE_KEY = 'room';

/** What one Room operation leaves for the Durable Object: the messages to deliver, and the Guest to tie to the sender's Connection after the save (only after a hello). */
interface Outcome {
  out: Outgoing[];
  joined?: GuestId;
}
const WS_OPEN = 1;

const deps: RoomDeps = {
  rules: stubRules,
  newGuestId: () => crypto.randomUUID(),
  newToken: () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''),
  newSeed: () => crypto.getRandomValues(new Uint32Array(1))[0] ?? 0,
};

export class RoomObject extends DurableObject<Env> {
  private room: Room | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // A client keeps its Connection alive with pings; the runtime answers them without waking this object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    void ctx.blockConcurrencyWhile(async () => {
      const state = await ctx.storage.get<RoomState>(STORAGE_KEY);
      if (state) this.room = this.load(state);
    });
  }

  /** Makes the Room. False if this object already holds one. */
  async create(code: RoomCode): Promise<boolean> {
    if (this.room) return false;
    const state = newRoomState(code, stubMap);
    await this.ctx.storage.put(STORAGE_KEY, state);
    this.room = this.load(state);
    return true;
  }

  async status(): Promise<RoomStatus | null> {
    return this.room?.status ?? null;
  }

  override async fetch(request: Request): Promise<Response> {
    if (!this.room) return errorResponse(404, NO_SUCH_ROOM);
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return errorResponse(426, 'Expected a WebSocket upgrade.');
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ guestId: null } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    if (!this.room) return sendError(ws, { code: 'serverError' }, 'The Room is gone.');
    const parsed = parseClientMessage(data);
    if (!parsed.ok) return sendError(ws, { code: 'badMessage' }, parsed.error, parsed.ref);
    const message = parsed.message;
    const guestId = attachment(ws).guestId;

    let operation: (room: Room) => Outcome;
    if (guestId !== null) {
      operation = (room) => ({ out: room.receive(guestId, message) });
    } else if (message.type === 'hello') {
      operation = (room) => {
        const { guestId: joined, out } = room.hello(message);
        return joined === null ? { out } : { out, joined };
      };
    } else {
      return sendError(ws, { code: 'helloFirst' }, 'Say hello first.', message.ref);
    }
    if (!(await this.commit(ws, operation))) {
      sendError(ws, { code: 'serverError' }, 'Something went wrong in the server. Nothing changed.', message.ref);
    }
  }

  /**
   * Runs one operation on the Room and saves the new state if it changed. Only
   * after the save does it tie the sender's Connection to `joined` (a Guest
   * who said hello) and deliver the messages. On a throw (a bug in the server
   * or the Rules, or a failed save) it rebuilds the Room from the last saved
   * state, so memory and storage stay in step, sends nothing, and returns false.
   */
  private async commit(sender: WebSocket, operation: (room: Room) => Outcome): Promise<boolean> {
    const room = this.room;
    if (!room) return false;
    const before = room.roomState;
    let outcome: Outcome;
    try {
      outcome = operation(room);
      if (room.roomState !== before) await this.ctx.storage.put(STORAGE_KEY, room.roomState);
    } catch (e) {
      console.error('Room error', e);
      this.room = this.load(before);
      return false;
    }
    if (outcome.joined !== undefined) sender.serializeAttachment({ guestId: outcome.joined } satisfies Attachment);
    this.deliver(sender, outcome.out);
    return true;
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    await this.handleConnectionClosed(ws);
    try {
      ws.close();
    } catch {
      // Already closed.
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.handleConnectionClosed(ws);
  }

  /**
   * A Connection closed. If it was the Guest's last one, the Guest is no
   * longer connected, and a Guest without a Seat leaves the Room, which is saved.
   */
  private async handleConnectionClosed(ws: WebSocket): Promise<void> {
    const guestId = attachment(ws).guestId;
    if (guestId === null) return;
    const stillHere = this.openConnections().some((open) => open.ws !== ws && open.guestId === guestId);
    if (!stillHere) await this.commit(ws, (room) => ({ out: room.disconnect(guestId) }));
  }

  /** A Room for this state, with the Guests who have an open Connection now. */
  private load(state: RoomState): Room {
    return new Room(state, deps, this.openConnections().map((open) => open.guestId));
  }

  /** Every open Connection on which a Guest said hello, with that Guest's id. */
  private openConnections(): { ws: WebSocket; guestId: GuestId }[] {
    return this.ctx.getWebSockets().flatMap((ws) => {
      const guestId = attachment(ws).guestId;
      return guestId !== null && ws.readyState === WS_OPEN ? [{ ws, guestId }] : [];
    });
  }

  private deliver(sender: WebSocket, out: Outgoing[]): void {
    if (out.length === 0) return;
    let byGuest: Map<GuestId, WebSocket[]> | undefined;
    for (const item of out) {
      if (item.to === 'sender') {
        send(sender, item.message);
        continue;
      }
      byGuest ??= this.connectionsByGuest();
      for (const ws of byGuest.get(item.guestId) ?? []) send(ws, item.message);
    }
  }

  private connectionsByGuest(): Map<GuestId, WebSocket[]> {
    const map = new Map<GuestId, WebSocket[]>();
    for (const { ws, guestId } of this.openConnections()) map.set(guestId, [...(map.get(guestId) ?? []), ws]);
    return map;
  }
}

function attachment(ws: WebSocket): Attachment {
  return (ws.deserializeAttachment() as Attachment | null) ?? { guestId: null };
}

/** Sends one message. A Connection that is closing just misses it. */
function send(ws: WebSocket, message: ServerMessage): void {
  try {
    ws.send(JSON.stringify(message));
  } catch {
    // The Connection closed between the check and the send; its close handler runs next.
  }
}

function sendError(ws: WebSocket, reason: ErrorReason, message: string, ref?: string): void {
  send(ws, errorMessage(reason, message, ref));
}
