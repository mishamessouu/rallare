// Which of the two boards this computer shows: the 3D board for a real
// graphics card, the Photo board for every other computer. No three.js here.

export type BoardKind = '3d' | 'photo';

/** Graphics cards that are really the processor, by the names browsers give them. */
export const isNoCard = (renderer: string) => /swiftshader|llvmpipe|softpipe|lavapipe|basic render|software|\bwarp\b/i.test(renderer);

/**
 * `asked` is what the address says, for tests. `remembered` is what a person
 * chose, or what this computer learned about itself. `renderer` is the name of
 * the graphics card, or null when the browser does not offer one.
 */
export function chooseBoard(asked: string | null, remembered: string | null, renderer: string | null): BoardKind {
  if (asked === 'photo' || asked === '3d') return asked;
  if (renderer === null || remembered === 'photo') return 'photo';
  if (remembered === '3d') return '3d';
  return isNoCard(renderer) ? 'photo' : '3d';
}

/** Asks the browser, on a canvas that nobody sees. */
function findCard(): string | null {
  try {
    // Without the caveat a browser may answer with a slow one. A person can still choose 3D there.
    const real = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true }) as WebGL2RenderingContext | null;
    const gl = real ?? document.createElement('canvas').getContext('webgl2');
    if (!gl) return null;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return real ? name : `${name} (software)`;
  } catch {
    return null;
  }
}

const KEY = 'rallare:board';
const asked = new URLSearchParams(location.search).get('board');
const recall = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

let card: string | null | undefined;
let now: BoardKind | undefined;
const listeners = new Set<() => void>();

/** The board on screen now, for `useSyncExternalStore`, and the ways to change it. */
export const howToDraw = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  snapshot(): BoardKind {
    now ??= chooseBoard(asked, recall(), howToDraw.card());
    return now;
  },
  /** The name of the graphics card, or null. Without one there is nothing to choose. */
  card(): string | null {
    if (card === undefined) card = findCard();
    return card;
  },
  /** True when a person or the address asked for the board on screen. Then a slow computer does not change it. */
  asked: () => now === asked || recall() === '3d',
  /** `remember` keeps the choice for the next visit. */
  show(kind: BoardKind, remember: boolean): void {
    now = kind;
    if (remember) try { localStorage.setItem(KEY, kind); } catch { /* private window: only for now */ }
    for (const listener of listeners) listener();
  },
};
