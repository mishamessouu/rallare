import { describe, expect, it } from 'vitest';
import { cleanCode, codeFromPath, isRoomPath } from '../src/room-link.js';

describe('Room codes', () => {
  it('reads what a person types or pastes', () => {
    for (const typed of ['KXMRT', ' kxmrt ', 'KXM-RT', 'https://example.com/r/kxmrt', 'https://example.com/r/KXMRT?stats=1', 'https://example.com/r/KXMRT.']) {
      expect(cleanCode(typed), typed).toBe('KXMRT');
    }
    for (const typed of ['', 'KXM', 'KXMRO', 'KXMR7', 'https://example.com/tutorial']) expect(cleanCode(typed), typed).toBeNull();
  });

  it('reads the Room page address', () => {
    expect(codeFromPath('/r/kxmrt')).toBe('KXMRT');
    expect(codeFromPath('/')).toBeNull();
    expect(codeFromPath('/r/kxmrt/more')).toBeNull();
    expect(codeFromPath('/R/KXMRT')).toBe('KXMRT');
    expect(codeFromPath('/r/KXMRT.')).toBe('KXMRT');
  });

  it('knows a damaged Join link from another page', () => {
    for (const path of ['/r/KXMR', '/r/KXMIL', '/r/', '/r', '/r/KXMRT/more']) {
      expect(codeFromPath(path), path).toBeNull();
      expect(isRoomPath(path), path).toBe(true);
    }
    for (const path of ['/', '/tutorial', '/rules']) expect(isRoomPath(path), path).toBe(false);
  });
});
