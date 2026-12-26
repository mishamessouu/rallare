import { describe, expect, it } from 'vitest';
import { cleanCode, codeFromPath } from '../src/room-link.js';

describe('Room codes', () => {
  it('reads what a person types or pastes', () => {
    for (const typed of ['KXMRT', ' kxmrt ', 'KXM-RT', 'https://example.com/r/kxmrt', 'https://example.com/r/KXMRT?stats=1']) {
      expect(cleanCode(typed), typed).toBe('KXMRT');
    }
    for (const typed of ['', 'KXM', 'KXMRO', 'KXMR7', 'https://example.com/tutorial']) expect(cleanCode(typed), typed).toBeNull();
  });

  it('reads the Room page address', () => {
    expect(codeFromPath('/r/kxmrt')).toBe('KXMRT');
    expect(codeFromPath('/')).toBeNull();
    expect(codeFromPath('/r/kxmrt/more')).toBeNull();
  });
});
