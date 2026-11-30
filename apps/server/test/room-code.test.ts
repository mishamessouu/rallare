import { describe, expect, it } from 'vitest';
import { newRoomCode, parseRoomCode } from '../src/room-code.js';

// The published format (PROTOCOL.md), written out here on purpose, not taken
// from room-code.ts: five capital letters, no I, L, or O.
const PUBLISHED_FORMAT = /^[ABCDEFGHJKMNPQRSTUVWXYZ]{5}$/;

describe('Room codes', () => {
  it('makes codes in the published format', () => {
    for (let i = 0; i < 500; i++) expect(newRoomCode()).toMatch(PUBLISHED_FORMAT);
  });

  it('accepts a code in lower case and gives it back in capitals', () => {
    expect(parseRoomCode('kxmrt')).toBe('KXMRT');
    expect(parseRoomCode('KxMrT')).toBe('KXMRT');
  });

  it.each(['ABCDI', 'ABCDL', 'ABCDO', 'ABCD', 'ABCDEF', 'ABC1E', 'ABC E', ''])('refuses %j', (text) => {
    expect(parseRoomCode(text)).toBeNull();
  });
});
