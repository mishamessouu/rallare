// STOP-GAP (issue #42): one online Game inside one Cloudflare Durable Object.
// This file holds the logic and no Cloudflare types, so vitest runs it in
// Node. `index.ts` adapts it to the Durable Object, its SQLite storage, and
// its hibernatable WebSockets. Delete this folder when the Rooms server
// (apps/server, #8 #20 #21) lands.
import type { PlayerId } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import { Games, type Connection, type GameRecord, type OnlineGame } from '../online/games.js';
import type { HostLinks } from '../online/protocol.js';

/** A Game id: 16 hex characters. It names the Game's Durable Object and is not a secret. */
export const GAME_ID = /^[0-9a-f]{16}$/;
/** A Seat or Host token: `<Game id>-<32 hex characters>`. The second part is the secret. */
export const TOKEN = /^([0-9a-f]{16})-[0-9a-f]{32}$/;

/** The Game id inside a Seat or Host token, or null when the token has the wrong shape. */
export function gameIdOf(token: string): string | null {
  return TOKEN.exec(token)?.[1] ?? null;
}

export function randomHex(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return [...buffer].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The storage of one Room. The Durable Object keeps it in SQLite. */
export interface RoomStore {
  /** The stored Game record with every accepted Action in order, or null for an empty Room. */
  load(): GameRecord | null;
  /** Store what is new in the record: the Game once, then each Action not yet stored. */
  save(record: GameRecord): void;
}

/** One open WebSocket of a Seat. `player` comes from the WebSocket's attachment, so it survives hibernation. */
export interface SeatConnection {
  readonly player: PlayerId;
  send(text: string): void;
}

/**
 * One Game and the connections of its Seats. The Durable Object can hibernate
 * between any two calls, so every call gets the open connections again, and the
 * Game state comes back by replay of the stored Game record.
 */
export class Room {
  private games: Games | null = null;
  private game: OnlineGame | null = null;
  private loaded = false;

  /** `seed` fixes the Seed of a new Game, for tests. */
  constructor(private readonly store: RoomStore, private readonly seed?: () => number) {}

  /** Start the Game of this Room. Refuses when the Room already holds a Game. */
  create(id: string, input: unknown): HostLinks | { error: string } {
    if (!GAME_ID.test(id)) return { error: 'No such Game.' };
    if (this.load()) return { error: 'This Game exists already.' };
    const games = this.newGames(id);
    const game = games.create(input, id);
    if ('error' in game) return game;
    this.games = games;
    this.game = game;
    return game.links();
  }

  /** The Host page's links, with who is connected now. Null for a wrong Host token. */
  links(hostToken: string, connections: readonly SeatConnection[]): HostLinks | null {
    const game = this.load();
    if (!game || game.record.hostToken !== hostToken) return null;
    this.sync(game, connections);
    return game.links();
  }

  /** The Player of a Seat token, or null. */
  seat(token: string): PlayerId | null {
    return this.load()?.player(token) ?? null;
  }

  /** A Connection opened or closed: send every open Connection its own Player's state. */
  changed(connections: readonly SeatConnection[]): void {
    const game = this.load();
    if (!game) return;
    this.sync(game, connections);
    this.games!.broadcast(game);
  }

  /** One text message from a Connection. Malformed and oversized messages are ignored, as on the Node server. */
  receive(from: SeatConnection, connections: readonly SeatConnection[], text: string): void {
    const game = this.load();
    if (!game) return;
    this.sync(game, connections);
    this.games!.receive({ player: from.player, send: (t) => from.send(t), game }, text);
  }

  /** The Game state, for tests. */
  get current(): OnlineGame | null {
    return this.load();
  }

  private load(): OnlineGame | null {
    if (this.loaded) return this.game;
    const record = this.store.load();
    if (record) {
      const games = this.newGames(record.id);
      // A record that no longer replays (another rules version) throws here,
      // on every call, so nothing can overwrite the stored record.
      this.game = games.restore(record);
      this.games = games;
    }
    this.loaded = true;
    return this.game;
  }

  private newGames(id: string): Games {
    return new Games(US_MAP, {
      save: (record) => this.store.save(record),
      maxGames: 1,
      token: () => `${id}-${randomHex(16)}`,
      ...(this.seed ? { seed: this.seed } : {}),
    });
  }

  /** The Connections of the Game are exactly the open connections. */
  private sync(game: OnlineGame, connections: readonly SeatConnection[]): void {
    game.connections.clear();
    for (const s of connections) {
      const connection: Connection & { game: OnlineGame } = { player: s.player, send: (t) => s.send(t), game };
      game.connections.add(connection);
    }
  }
}
