import { describe, expect, it } from 'vitest';
import { MESSAGE_MAX_BYTES, parseClientMessage } from '../src/protocol.js';

const parse = (value: unknown) => parseClientMessage(JSON.stringify(value));

// The runtime has TextEncoder; the plain ES2023 types this package checks against do not.
declare class TextEncoder {
  encode(text: string): Uint8Array;
}

/**
 * A start message of exactly `bytes` UTF-8 bytes: padded with 'x' (1 byte
 * each), and ending in `suffix`. The suffix is measured by the runtime's own
 * encoder, not by the parser's counter, so the test checks the counter.
 */
function paddedStart(bytes: number, suffix = ''): string {
  const head = '{"type":"start","pad":"';
  const tail = '"}';
  const suffixBytes = new TextEncoder().encode(suffix).length;
  return head + 'x'.repeat(bytes - head.length - tail.length - suffixBytes) + suffix + tail;
}

describe('parseClientMessage', () => {
  it.each([
    [{ type: 'hello', name: 'Ada' }],
    [{ type: 'hello', name: 'Ada', token: 'abc' }],
    [{ type: 'sit', seat: 0 }],
    [{ type: 'leaveSeat' }],
    [{ type: 'clearSeat', seat: 1 }],
    [{ type: 'start' }],
    [{ type: 'action', action: { type: 'drawDeck' } }],
    [{ type: 'action', action: { type: 'drawTickets' } }],
    [{ type: 'action', action: { type: 'drawMarket', index: 4 } }],
    [{ type: 'action', action: { type: 'drawMarket', index: 15 } }],
    [{ type: 'action', action: { type: 'keepTickets', ticketIds: ['t1', 't2'] } }],
    [{ type: 'action', action: { type: 'claimRoute', routeId: 'r9', cards: { red: 3, wild: 1 } } }],
  ])('accepts %j unchanged', (message) => {
    expect(parse(message)).toEqual({ ok: true, message });
  });

  it('keeps ref and echoes it on errors', () => {
    expect(parse({ type: 'start', ref: 'r1' })).toEqual({ ok: true, message: { type: 'start', ref: 'r1' } });
    expect(parse({ type: 'sit', seat: 9, ref: 'r2' })).toMatchObject({ ok: false, ref: 'r2' });
  });

  it.each([null, '', 'x'.repeat(65)])('treats a hello token of %j as no token, so the Guest is new', (token) => {
    expect(parse({ type: 'hello', name: 'Ada', token })).toEqual({ ok: true, message: { type: 'hello', name: 'Ada' } });
  });

  it('treats a null ref as no ref', () => {
    expect(parse({ type: 'start', ref: null })).toEqual({ ok: true, message: { type: 'start' } });
    expect(parse({ type: 'sit', seat: 9, ref: null })).not.toHaveProperty('ref');
  });

  it('accepts an empty ref and echoes it', () => {
    expect(parse({ type: 'start', ref: '' })).toEqual({ ok: true, message: { type: 'start', ref: '' } });
    expect(parse({ type: 'sit', seat: 9, ref: '' })).toMatchObject({ ok: false, ref: '' });
  });

  it('drops unknown fields so nothing extra reaches the Rules', () => {
    const result = parse({ type: 'action', extra: 1, action: { type: 'drawDeck', player: 's1' } });
    expect(result).toEqual({ ok: true, message: { type: 'action', action: { type: 'drawDeck' } } });
  });

  it.each([
    ['an array', []],
    ['null', null],
    ['an unknown type', { type: 'shout' }],
    ['a hello with no name', { type: 'hello' }],
    ['a seat out of range', { type: 'sit', seat: 4 }],
    ['a negative seat', { type: 'sit', seat: -1 }],
    ['a fractional seat', { type: 'sit', seat: 1.5 }],
    ['a seat as a string', { type: 'sit', seat: '1' }],
    ['an action that is not an object', { type: 'action', action: 'drawDeck' }],
    ['an unknown action', { type: 'action', action: { type: 'win' } }],
    ['an action type from the object prototype', { type: 'action', action: { type: 'toString' } }],
    ['a market index of 16', { type: 'action', action: { type: 'drawMarket', index: 16 } }],
    ['a message type that v1 does not have', { type: 'addBot', seat: 1 }],
    ['a ref that is not a string', { type: 'start', ref: 1 }],
    ['a token that is not a string', { type: 'hello', name: 'Ada', token: 7 }],
    ['an unknown Train card', { type: 'action', action: { type: 'claimRoute', routeId: 'r1', cards: { gold: 1 } } }],
    ['a negative Train card count', { type: 'action', action: { type: 'claimRoute', routeId: 'r1', cards: { red: -1 } } }],
    ['Destination ticket ids that are not strings', { type: 'action', action: { type: 'keepTickets', ticketIds: [1] } }],
    ['an empty Destination ticket id', { type: 'action', action: { type: 'keepTickets', ticketIds: [''] } }],
    ['an empty Route id', { type: 'action', action: { type: 'claimRoute', routeId: '', cards: {} } }],
    ['a Route id that is not a string', { type: 'action', action: { type: 'claimRoute', routeId: 1, cards: {} } }],
    ['a long ref', { type: 'start', ref: 'x'.repeat(65) }],
  ])('rejects %s', (_name, value) => {
    expect(parse(value).ok).toBe(false);
  });

  it.each([
    ['text that is not JSON', '{'],
    ['a Train card name like __proto__', '{"type":"action","action":{"type":"claimRoute","routeId":"r1","cards":{"__proto__":1}}}'],
  ])('rejects %s', (_name, text) => {
    expect(parseClientMessage(text).ok).toBe(false);
  });

  it('rejects a binary frame', () => {
    expect(parseClientMessage(new Uint8Array([123, 125]).buffer)).toEqual({ ok: false, error: 'Send text, not binary.' });
  });

  it(`accepts a frame of exactly ${MESSAGE_MAX_BYTES} bytes and rejects one byte more, counting UTF-8 bytes`, () => {
    expect(parseClientMessage(paddedStart(MESSAGE_MAX_BYTES)).ok).toBe(true);
    expect(parseClientMessage(paddedStart(MESSAGE_MAX_BYTES + 1))).toEqual({ ok: false, error: `A message is at most ${MESSAGE_MAX_BYTES} bytes.` });
    // 'é' is one UTF-16 unit but two UTF-8 bytes, so a short string can still be too large.
    const wide = paddedStart(MESSAGE_MAX_BYTES + 1, 'é'.repeat(8000));
    expect(wide.length).toBeLessThan(MESSAGE_MAX_BYTES);
    expect(parseClientMessage(wide).ok).toBe(false);
  });

  it('counts a 4-byte emoji and a lone surrogate the way UTF-8 sends them', () => {
    // 🚂 is one code point of 4 bytes; a lone surrogate is sent as U+FFFD, 3 bytes.
    expect(parseClientMessage(paddedStart(MESSAGE_MAX_BYTES, '🚂')).ok).toBe(true);
    expect(parseClientMessage(paddedStart(MESSAGE_MAX_BYTES + 1, '🚂')).ok).toBe(false);
    expect(parseClientMessage(paddedStart(MESSAGE_MAX_BYTES, '\uD800')).ok).toBe(true);
    expect(parseClientMessage(paddedStart(MESSAGE_MAX_BYTES + 1, '\uD800')).ok).toBe(false);
  });

  it('counts the ref limit in characters, so 64 emoji fit and 65 do not', () => {
    expect(parse({ type: 'start', ref: '🚂'.repeat(64) }).ok).toBe(true);
    expect(parse({ type: 'start', ref: '🚂'.repeat(65) }).ok).toBe(false);
  });

  it('gives no ref for a frame it cannot read', () => {
    expect(parseClientMessage('{"type":"start","ref":"r1"')).not.toHaveProperty('ref');
  });
});
