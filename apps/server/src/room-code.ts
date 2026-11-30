// The Room code: five capital letters with no I, L, or O, so it is easy to
// read aloud. This module is the only place that knows its format.

import type { RoomCode } from './protocol.js';

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const LENGTH = 5;
/** A whole Room code, in any case. */
const PATTERN = new RegExp(`^[${LETTERS}]{${LENGTH}}$`, 'i');

/** A new random Room code. Rejection sampling keeps every letter equally likely. */
export function newRoomCode(): RoomCode {
  const limit = 256 - (256 % LETTERS.length);
  let code = '';
  while (code.length < LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(LENGTH * 2))) {
      if (byte < limit && code.length < LENGTH) code += LETTERS[byte % LETTERS.length];
    }
  }
  return code as RoomCode;
}

/** The Room code in `text`, in capitals, or null if `text` is not one. */
export function parseRoomCode(text: string): RoomCode | null {
  return PATTERN.test(text) ? (text.toUpperCase() as RoomCode) : null;
}
