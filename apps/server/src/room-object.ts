// One Durable Object per Room (ADR-0005). It stores RoomState, owns the Room's
// Connections, and passes messages between them and Room (room.ts), which holds
// every rule of the Room. Each Connection is a WebSocket on the Hibernation
// API, so the object can sleep while Connections stay open; a Connection's
// attachment keeps who it speaks for.
import { DurableObject } from 'cloudflare:workers';
import { US_MAP } from '@rallare/maps';
import { PING, PONG, parseClientMessage, type Created, type ServerMessage } from './protocol.js';
import { Room, type Answer, type GuestId, type Outgoing, type RoomDeps, type RoomState } from './room.js';

export interface Env {
  ROOMS: DurableObjectNamespace<RoomObject>;
  /** Rate limits for each address: new Rooms, and new Connections. */
  CREATE_LIMIT: RateLimit;
  CONNECT_LIMIT: RateLimit;
  /** The built client. */
  ASSETS: Fetcher;
  /** Overrides ROOM_LIFE_MS, for tests. */
  ROOM_LIFE_MS?: string;
  /** Overrides SILENT_MS, for tests. */
  SILENT_MS?: string;
}

/** What a Connection remembers through hibernation. Null before its `hello`. */
interface Attachment {
  guest: GuestId | null;
  /** When its last message came. Pings do not count here: the runtime keeps their time. */
  heardAt: number;
}

const STORAGE_KEY = 'room';
/** A Room is kept for at least this long after the last change in it, and at most a seventh longer. */
const ROOM_LIFE_MS = 7 * 24 * 60 * 60 * 1000;
/** Four Guests with a few tabs each, and friends who open the Join link during a Game. */
const CONNECTIONS_MAX = 24;
/** A Connection without a ping for this long is dead. A page pings every 20 seconds, or once a minute in a hidden tab. */
const SILENT_MS = 150_000;
/** Messages one Connection may send in each window. Far more than a person can click. */
const MESSAGES_MAX = 300;
const MESSAGES_WINDOW_MS = 10_000;

const randomHex = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
const deps: RoomDeps = { map: US_MAP, newId: () => crypto.randomUUID(), newToken: randomHex, newSeed: randomHex };

export class RoomObject extends DurableObject<Env> {
  private room: Room | null = null;
  private expiresAt = 0;
  private readonly sent = new WeakMap<WebSocket, { count: number; since: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    void ctx.blockConcurrencyWhile(async () => {
      this.room = this.load(await ctx.storage.get<RoomState>(STORAGE_KEY));
      this.expiresAt = (await ctx.storage.getAlarm()) ?? 0;
    });
  }

  /** Makes the Room with its first Guest, the Host. Says why if it cannot. */
  async create(code: string, name: string): Promise<Created | 'taken' | 'badName'> {
    if (this.room) return 'taken';
    const room = Room.create(code, deps);
    const token = room.addFirst(name);
    if (token === null) return 'badName';
    await this.save(room.state);
    this.room = room;
    return { code, token };
  }

  /** Opens a Connection. The page says `hello` next. */
  override async fetch(): Promise<Response> {
    if (!this.room) return goneResponse();
    const open = this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN);
    if (open.length >= CONNECTIONS_MAX) {
      // Strangers must not lock the Guests out: one of their Connections makes place.
      const stranger = open.find((ws) => !attachmentOf(ws)?.guest);
      if (!stranger) return new Response('Too many Connections.', { status: 503 });
      stranger.close(1013, 'Too many Connections');
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    if (!this.room) return ws.close(1011, 'No Room');
    if (this.tooFast(ws)) return ws.close(1008, 'Too many messages');
    const attachment = attachmentOf(ws);
    const message = parseClientMessage(data);
    // `hello` comes first, and only once.
    if (!message || (message.type === 'hello') !== (attachment === null)) return send(ws, { type: 'error', code: 'badMessage' });
    if (message.type === 'check') return this.closeSilent();
    await this.commit(ws, (room) => room.receive(attachment?.guest ?? null, message));
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    try { ws.close(); } catch { /* already closed */ }
    await this.closed(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.closed(ws);
  }

  /** Nothing has happened here for ROOM_LIFE_MS or a little more: the Room and its storage go. */
  override async alarm(): Promise<void> {
    this.room = null;
    await this.ctx.storage.deleteAll();
    for (const ws of this.ctx.getWebSockets()) sendGone(ws);
  }

  /** A laptop that sleeps or loses its network never says goodbye. Its Guest is away once its pings stop. */
  private async closeSilent(): Promise<void> {
    const oldest = Date.now() - Number(this.env.SILENT_MS ?? SILENT_MS);
    for (const { ws, heardAt } of this.connections()) {
      const pingedAt = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
      if (Math.max(heardAt, pingedAt) >= oldest) continue;
      ws.close(1001, 'Silent');
      await this.closed(ws);
    }
  }

  private async closed(ws: WebSocket): Promise<void> {
    const guest = attachmentOf(ws)?.guest;
    if (!guest || this.connections().some((open) => open.ws !== ws && open.guest === guest)) return;
    await this.commit(ws, (room) => ({ guest, out: room.disconnect(guest) }));
  }

  /**
   * Runs one operation on the Room, saves the new state if it changed, and
   * only then delivers the messages. On a throw (a bug, or a failed save) the
   * Room goes back to the last saved state and the sender's Connection closes:
   * their page connects again and gets the true picture.
   */
  private async commit(sender: WebSocket, operation: (room: Room) => Answer): Promise<void> {
    const room = this.room;
    if (!room) return;
    const before = room.state;
    let answer: Answer;
    try {
      answer = operation(room);
      if (room.state !== before) await this.save(room.state);
    } catch (e) {
      console.error('Room error', e);
      this.room = this.load(before);
      return sender.close(1011, 'Server error');
    }
    try { sender.serializeAttachment({ guest: answer.guest, heardAt: Date.now() } satisfies Attachment); } catch { /* it closed */ }
    this.deliver(sender, answer.out);
  }

  /**
   * Saves the Room and keeps its end at least one life away. A move of the end
   * costs a write too, so it goes a seventh too far and then rests that long.
   */
  private async save(state: RoomState): Promise<void> {
    const life = Number(this.env.ROOM_LIFE_MS ?? ROOM_LIFE_MS);
    await this.ctx.storage.put(STORAGE_KEY, state);
    if (this.expiresAt - Date.now() >= life) return;
    this.expiresAt = Date.now() + Math.ceil((life * 8) / 7);
    await this.ctx.storage.setAlarm(this.expiresAt);
  }

  private load(state: RoomState | undefined): Room | null {
    if (state?.version !== 2) return null;
    return new Room(state, deps, new Set(this.connections().flatMap((open) => open.guest ?? [])));
  }

  /** Every open Connection that said hello. */
  private connections(): (Attachment & { ws: WebSocket })[] {
    return this.ctx.getWebSockets().flatMap((ws) => {
      const attachment = attachmentOf(ws);
      return attachment && ws.readyState === WebSocket.OPEN ? [{ ws, ...attachment }] : [];
    });
  }

  private deliver(sender: WebSocket, out: Outgoing[]): void {
    const open = this.connections();
    for (const { to, message } of out) {
      if (to === 'sender') { send(sender, message); continue; }
      const guest = to === 'watchers' ? null : to.guest;
      for (const { ws } of open.filter((c) => c.guest === guest)) {
        // A person who waits for the Game to end stays connected; one who left does not.
        if (message.type === 'gone' && message.reason !== 'playing') sendGone(ws, message.reason);
        else send(ws, message);
      }
    }
  }

  private tooFast(ws: WebSocket): boolean {
    const now = Date.now();
    const window = this.sent.get(ws);
    if (!window || now - window.since > MESSAGES_WINDOW_MS) {
      this.sent.set(ws, { count: 1, since: now });
      return false;
    }
    return ++window.count > MESSAGES_MAX;
  }
}

function attachmentOf(ws: WebSocket): Attachment | null {
  return ws.deserializeAttachment() as Attachment | null;
}

/** Sends one message. A Connection that is closing just misses it. */
function send(ws: WebSocket, message: ServerMessage): void {
  try { ws.send(JSON.stringify(message)); } catch { /* its close handler runs next */ }
}

function sendGone(ws: WebSocket, reason: 'noRoom' | 'removed' | 'left' = 'noRoom'): void {
  send(ws, { type: 'gone', reason });
  try { ws.close(1000, 'gone'); } catch { /* already closed */ }
}

/** A page cannot read an HTTP error on a WebSocket, so "no such Room" is a message on a Connection that closes at once. */
export function goneResponse(): Response {
  const { 0: client, 1: server } = new WebSocketPair();
  server.accept();
  sendGone(server);
  return new Response(null, { status: 101, webSocket: client });
}
