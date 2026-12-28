// Every computer gets the board it can draw.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const GEFORCE = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Ti Direct3D11 vs_5_0 ps_5_0, D3D11)';

beforeEach(() => {
  vi.resetModules();
  const kept = new Map<string, string>();
  vi.stubGlobal('location', { search: '' });
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ getExtension: () => null, RENDERER: 1, getParameter: () => GEFORCE }) }) });
});
const load = () => import('../src/board/how-to-draw.js');

describe('which board a computer shows', () => {
  it('gives the 3D board to a real graphics card, also a weak one', async () => {
    const { chooseBoard } = await load();
    for (const name of [GEFORCE, 'ANGLE (Intel, Mesa Intel(R) HD Graphics 3000 (SNB GT2), OpenGL 3.3)', 'Apple GPU', 'Mali-G52']) expect(chooseBoard(null, null, name), name).toBe('3d');
  });

  it('gives the Photo board to a computer without one', async () => {
    const { chooseBoard } = await load();
    for (const name of [null, 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', 'llvmpipe (LLVM 15.0.7, 256 bits)', 'softpipe',
      'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)', 'WARP']) expect(chooseBoard(null, null, name), String(name)).toBe('photo');
  });

  it('follows the address first, then what it remembers', async () => {
    const { chooseBoard } = await load();
    expect(chooseBoard('3d', 'photo', null)).toBe('3d');
    expect(chooseBoard('photo', '3d', GEFORCE)).toBe('photo');
    expect(chooseBoard(null, 'photo', GEFORCE)).toBe('photo');
    expect(chooseBoard(null, '3d', 'llvmpipe')).toBe('3d');
    // Somebody took the graphics card out: a 3D board is not possible any more.
    expect(chooseBoard(null, '3d', null)).toBe('photo');
  });

  it('remembers a choice for the next visit, but not a board that only failed today', async () => {
    const first = (await load()).howToDraw;
    expect(first.snapshot()).toBe('3d');
    first.show('photo', false);
    expect(first.snapshot()).toBe('photo');
    vi.resetModules();
    const second = (await load()).howToDraw;
    expect(second.snapshot()).toBe('3d');
    second.show('photo', true);
    vi.resetModules();
    expect((await load()).howToDraw.snapshot()).toBe('photo');
  });
});
