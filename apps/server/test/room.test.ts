// The rules of a Room, through its one interface: `receive` and `disconnect`.
import { describe, expect, it } from 'vitest';
import { US_MAP } from '@rallare/maps';
import { NAME_MAX, PLAYER_COLORS, PROTOCOL_VERSION, type GameMessage, type ServerMessage } from '../src/protocol.js';
import { Room, cleanName, type GuestId, type Outgoing, type RoomDeps, type RoomMessage } from '../src/room.js';

type Lobby = Extract<ServerMessage, { type: 'lobby' }>;

/** A Room with one Connection for each person, which remembers what it received. */
class Table {
  private ids = 0;
  private readonly deps: RoomDeps = {
    map: US_MAP,
    newId: () => `g${++this.ids}`,
    newToken: () => `token-${this.ids}`,
    newSeed: () => 7,
  };
  room = Room.create('KXMRT', this.deps);
  readonly people = new Map<string, { guest: GuestId | null; got: ServerMessage[] }>();

  /** Opens a Connection for `who` and says hello. */
  open(who: string, token?: string): this {
    this.people.set(who, { guest: null, got: [] });
    return this.send(who, token === undefined ? { type: 'hello' } : { type: 'hello', token });
  }

  send(who: string, message: RoomMessage): this {
    const person = this.people.get(who)!;
    const { guest, out } = this.room.receive(person.guest, message);
    person.guest = guest;
    this.deliver(out, who);
    return this;
  }

  /** The Connection of `who` closes. */
  close(who: string): this {
    const { guest } = this.people.get(who)!;
    this.people.delete(who);
    if (guest) this.deliver(this.room.disconnect(guest), who);
    return this;
  }

  /** Everybody opens the Join link and joins, in order. */
  static with(...names: string[]): Table {
    const table = new Table();
    for (const name of names) table.open(name).send(name, { type: 'join', name });
    return table;
  }

  static playing(...names: string[]): Table {
    const table = Table.with(...names);
    for (const name of names.slice(1)) table.send(name, { type: 'ready', ready: true });
    return table.send(names[0]!, { type: 'start' });
  }

  /** Everybody plays the first legal Action until the Game ends. */
  playToEnd(): this {
    for (let i = 0; i < 3000; i++) {
      const next = [...this.people.keys()].map((who) => ({ who, action: this.game(who).legal[0] })).find((n) => n.action);
      if (!next) return this;
      this.send(next.who, { type: 'action', action: next.action! });
    }
    throw new Error('the Game did not end');
  }

  last(who: string): ServerMessage {
    return this.people.get(who)!.got.at(-1)!;
  }
  lobby(who: string): Lobby {
    return this.last(who) as Lobby;
  }
  game(who: string): GameMessage {
    return this.people.get(who)!.got.findLast((m) => m.type === 'game')!;
  }

  private deliver(out: Outgoing[], sender: string): void {
    for (const { to, message } of out) {
      for (const [who, person] of this.people) {
        const mine = to === 'sender' ? who === sender : person.guest === (to === 'watchers' ? null : to.guest);
        if (mine) person.got.push(message);
      }
    }
  }
}

const refused = (code: string) => ({ type: 'lobbyError', code });

describe('the Lobby', () => {
  it('shows the Lobby to a person who has not joined, and gives a Guest who joins the next Seat and a free colour', () => {
    const table = Table.with('Ada').open('Bo');
    expect(table.people.get('Bo')!.got).toMatchObject([{ type: 'welcome', protocol: PROTOCOL_VERSION }, { type: 'lobby', you: null, seats: [{ name: 'Ada' }] }]);
    table.send('Bo', { type: 'join', name: '  Bo \n B ' });
    expect(table.lobby('Ada').seats).toMatchObject([
      { name: 'Ada', color: PLAYER_COLORS[0], connected: true },
      { name: 'Bo B', color: PLAYER_COLORS[1], connected: true, ready: false },
    ]);
    expect(table.lobby('Bo')).toMatchObject({ you: 'g2', host: 'g1' });
  });

  it('sends a Guest token only to its own Guest, once', () => {
    const table = Table.with('Ada', 'Bo');
    expect(JSON.stringify(table.people.get('Ada')!.got).match(/token-\d/g)).toEqual(['token-1']);
    expect(JSON.stringify(table.people.get('Bo')!.got).match(/token-\d/g)).toEqual(['token-2']);
  });

  it('refuses a fifth Guest, a bad name, and joining twice', () => {
    const table = Table.with('Ada', 'Bo', 'Cy', 'Di').open('Eve');
    expect(table.send('Eve', { type: 'join', name: 'Eve' }).last('Eve')).toEqual(refused('roomFull'));
    expect(table.send('Ada', { type: 'join', name: 'Ada' }).last('Ada')).toEqual(refused('alreadyJoined'));
    expect(table.send('Ada', { type: 'name', name: ' \u200b ' }).last('Ada')).toEqual(refused('badName'));
    expect(table.send('Eve', { type: 'ready', ready: true }).last('Eve')).toEqual(refused('notJoined'));
  });

  it('lets a Guest change name and colour, and keeps every colour unique', () => {
    const table = Table.with('Ada', 'Bo');
    table.send('Bo', { type: 'name', name: 'Bosse' }).send('Bo', { type: 'color', color: PLAYER_COLORS[4]! });
    expect(table.lobby('Ada').seats[1]).toMatchObject({ name: 'Bosse', color: PLAYER_COLORS[4] });
    expect(table.send('Ada', { type: 'color', color: PLAYER_COLORS[4]! }).last('Ada')).toEqual(refused('colorTaken'));
    expect(table.send('Ada', { type: 'color', color: '#ffffff' }).last('Ada')).toEqual(refused('badColor'));
  });

  it('starts only for the Host, with 2 Guests or more who are all Ready', () => {
    const table = Table.with('Ada');
    expect(table.send('Ada', { type: 'start' }).last('Ada')).toEqual(refused('tooFewPlayers'));
    table.open('Bo').send('Bo', { type: 'join', name: 'Bo' });
    expect(table.lobby('Bo').seats.map((s) => s.ready)).toEqual([true, false]);
    expect(table.send('Ada', { type: 'start' }).last('Ada')).toEqual(refused('notReady'));
    table.send('Bo', { type: 'ready', ready: true });
    expect(table.send('Bo', { type: 'start' }).last('Bo')).toEqual(refused('notHost'));
    table.send('Ada', { type: 'start' });
    for (const who of ['Ada', 'Bo']) expect(table.game(who)).toMatchObject({ type: 'game', turns: 0, view: { me: { name: who } } });
  });

  it('does not start with a Guest who is away, and counts them as Ready again when they are back', () => {
    const table = Table.with('Ada', 'Bo').send('Bo', { type: 'ready', ready: true }).close('Bo');
    expect(table.lobby('Ada').seats[1]).toMatchObject({ connected: false, ready: false });
    expect(table.send('Ada', { type: 'start' }).last('Ada')).toEqual(refused('notReady'));
    table.open('Bo', 'token-2').send('Ada', { type: 'start' });
    expect(table.last('Bo').type).toBe('game');
  });

  it('lets the Host remove a Guest, who can join again as somebody new', () => {
    const table = Table.with('Ada', 'Bo');
    expect(table.send('Bo', { type: 'remove', seat: 'g1' }).last('Bo')).toEqual(refused('notHost'));
    expect(table.send('Ada', { type: 'remove', seat: 'g1' }).last('Ada')).toEqual(refused('noSuchSeat'));
    table.send('Ada', { type: 'remove', seat: 'g2' });
    expect(table.last('Bo')).toEqual({ type: 'gone', reason: 'removed' });
    expect(table.lobby('Ada').seats).toHaveLength(1);
    expect(table.open('Bo', 'token-2').lobby('Bo').you).toBeNull();
  });

  it('passes the Host on when the Host leaves or loses the Connection, and back when they Reconnect', () => {
    const table = Table.with('Ada', 'Bo', 'Cy').close('Ada');
    expect(table.lobby('Bo')).toMatchObject({ host: 'g2', seats: [{ connected: false }, { ready: true }, { ready: false }] });
    expect(table.open('Ada', 'token-1').lobby('Bo').host).toBe('g1');
    table.send('Ada', { type: 'leave' });
    expect(table.last('Ada')).toEqual({ type: 'gone', reason: 'left' });
    expect(table.lobby('Cy')).toMatchObject({ host: 'g2', seats: [{ name: 'Bo' }, { name: 'Cy' }] });
  });
});

describe('the Game', () => {
  it('sends each Player their own view and legal Actions, and nothing hidden', () => {
    const table = Table.playing('Ada', 'Bo');
    const [ada, bo] = [table.game('Ada'), table.game('Bo')];
    for (const ticket of bo.view.me.pendingTickets) expect(JSON.stringify(ada)).not.toContain(`"${ticket}"`);
    expect(JSON.stringify(ada)).not.toMatch(/"(deck|rng|seed|discard|ticketPile|token)"/);
    expect(ada.legal.every((a) => a.type === 'keepTickets')).toBe(true);
  });

  it('refuses an illegal or malformed Action, and an Action from a person without a Seat', () => {
    const table = Table.playing('Ada', 'Bo').open('Eve');
    expect(table.send('Ada', { type: 'action', action: { type: 'drawDeck' } }).last('Ada')).toEqual({ type: 'error', code: 'wrongPhase' });
    const before = table.room.state;
    for (const junk of [undefined, null, 7, {}, { type: 'keepTickets' }, { type: 'claimRoute', cards: 1 }]) {
      expect(table.send('Ada', { type: 'action', action: junk as never }).last('Ada').type).toBe('error');
    }
    expect(table.send('Eve', { type: 'action', action: { type: 'drawDeck' } }).last('Eve')).toEqual({ type: 'error', code: 'noSeat' });
    expect(table.room.state).toBe(before);
  });

  it('waits for a Player who is away, and shows them the same Game when they Reconnect', () => {
    const table = Table.playing('Ada', 'Bo');
    const before = table.game('Bo');
    table.close('Bo');
    expect(table.game('Ada').seats.map((s) => s.connected)).toEqual([true, false]);
    expect(table.open('Bo', 'token-2').game('Bo')).toEqual(before);
  });

  it('lets a Player end a running Game only while another Player is away, and takes everybody back to the Lobby', () => {
    const table = Table.playing('Ada', 'Bo', 'Cy');
    expect(table.send('Bo', { type: 'again' }).last('Bo')).toEqual(refused('wrongStatus'));
    table.close('Cy').open('Eve').send('Eve', { type: 'again' });
    expect(table.last('Eve')).toEqual(refused('notJoined'));
    table.send('Bo', { type: 'again' });
    expect(table.lobby('Ada').seats).toMatchObject([{ name: 'Ada' }, { name: 'Bo', ready: false }, { name: 'Cy', ready: false, connected: false }]);
    expect(table.open('Cy', 'token-3').lobby('Cy')).toMatchObject({ type: 'lobby', you: 'g3' });
    table.close('Cy').send('Ada', { type: 'remove', seat: 'g3' }).send('Bo', { type: 'ready', ready: true }).send('Ada', { type: 'start' });
    expect(table.game('Ada').seats.map((s) => s.name)).toEqual(['Ada', 'Bo']);
  });

  it('tells a stranger that a Game runs, and shows them the Lobby after it', () => {
    const table = Table.with('Ada', 'Bo').open('Eve').send('Bo', { type: 'ready', ready: true }).send('Ada', { type: 'start' }).open('Dan');
    for (const who of ['Eve', 'Dan']) expect(table.last(who)).toEqual({ type: 'gone', reason: 'playing' });
    expect(table.send('Dan', { type: 'join', name: 'Dan' }).last('Dan')).toEqual(refused('wrongStatus'));
    expect(table.send('Ada', { type: 'again' }).last('Ada')).toEqual(refused('wrongStatus'));
    table.close('Eve').close('Dan').playToEnd().open('Eve').send('Bo', { type: 'again' });
    expect(table.lobby('Eve')).toMatchObject({ you: null, seats: [{ name: 'Ada' }, { name: 'Bo', ready: false }] });
  });

  it('lets a friend in after the Game when every Player is gone, and keeps the Final score until then', () => {
    const table = Table.playing('Ada', 'Bo').playToEnd().open('Eve').close('Ada');
    expect(table.last('Eve')).toEqual({ type: 'gone', reason: 'playing' });
    table.close('Bo');
    expect(table.lobby('Eve')).toMatchObject({ type: 'lobby', you: null, seats: [{ name: 'Ada' }, { name: 'Bo' }] });
    // A Player who only loads the page again still gets the Final score, and the door closes.
    expect(table.open('Bo', 'token-2').game('Bo').final).toHaveLength(2);
    expect(table.last('Eve')).toEqual({ type: 'gone', reason: 'playing' });
    expect(table.send('Eve', { type: 'join', name: 'Eve' }).last('Eve')).toEqual(refused('wrongStatus'));
    table.close('Bo').open('Dan').send('Dan', { type: 'join', name: 'Dan' });
    expect(table.lobby('Dan')).toMatchObject({ you: 'g3', host: 'g3', seats: [{ connected: false }, { connected: false }, { name: 'Dan' }] });
    expect(table.open('Ada', 'token-1').lobby('Ada')).toMatchObject({ type: 'lobby', you: 'g1' });
  });

  it('keeps a running Game closed to strangers when every Player is away', () => {
    const table = Table.playing('Ada', 'Bo').open('Eve').close('Ada').close('Bo');
    expect(table.send('Eve', { type: 'join', name: 'Eve' }).last('Eve')).toEqual(refused('wrongStatus'));
    expect(table.open('Ada', 'token-1').last('Ada').type).toBe('game');
  });

  it('ends with the Final score and a log, records every Action, and plays again with the same Guests', () => {
    const table = Table.playing('Ada', 'Bo').playToEnd();
    const end = table.game('Ada');
    expect(end).toMatchObject({ view: { phase: 'ended' }, legal: [], why: {} });
    expect(end.final).toHaveLength(2);
    expect(end.turns).toBeGreaterThan(20);
    expect(end.log).toHaveLength(30);
    expect(end.log.at(-1)).toEqual({ type: 'gameEnded' });
    expect(table.room.state.game!.record.actions.length).toBeGreaterThan(end.turns);
    table.send('Bo', { type: 'again' }).send('Ada', { type: 'again' });
    expect(table.lobby('Ada').seats.map((s) => [s.name, s.ready])).toEqual([['Ada', true], ['Bo', false]]);
    table.send('Bo', { type: 'ready', ready: true }).send('Ada', { type: 'start' });
    expect(table.game('Bo')).toMatchObject({ type: 'game', turns: 0, log: [] });
  });
});

it('cleans names', () => {
  expect(cleanName('  Åsa \t\n Öberg ')).toBe('Åsa Öberg');
  expect(cleanName('a\u202eb\u0000c')).toBe('abc');
  expect(cleanName('👩‍👩‍👧')).toBe('👩‍👩‍👧');
  expect(cleanName('x'.repeat(NAME_MAX + 1))).toBeNull();
  expect(cleanName('')).toBeNull();
});
