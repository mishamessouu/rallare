// STOP-GAP (issue #58): what the online pages know about a Room code, a Join
// link, and the Guest token kept in this browser. The server's own rules are
// in `online/rooms.ts`; a test checks that the numbers here match them.
// Delete it when the Rooms server (apps/server) lands.

export const NAME_MAX = 20;
export const ROOM_CODE_LENGTH = 6;
const CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
const TOKEN = /^[0-9a-f]{32}$/;

/** The path of a Room page, relative to the site root. */
export function roomPath(code: string): string {
  return `r/${code}`;
}

/** The 2D fallback path of a Room page, relative to the site root. */
export function room2dPath(code: string): string {
  return `r2d/${code}`;
}

/** The Join link of a Room: the one address every friend opens. */
export function joinLink(code: string): string {
  return new URL(`/${roomPath(code)}`, location.origin).href;
}

/** The Room code in this page's address (`/r/<CODE>` or `/r2d/<CODE>`), or null. */
export function codeFromPath(path: string): string | null {
  const code = /^\/r(?:2d)?\/([^/]+)$/.exec(path)?.[1]?.toUpperCase() ?? '';
  return CODE.test(code) ? code : null;
}

const key = (code: string) => `rallare:guest:${code}`;

/** The Guest token this browser keeps for a Room. Storage can be missing or blocked: then there is none. */
export function loadToken(code: string): string | null {
  try {
    const token = localStorage.getItem(key(code));
    return token && TOKEN.test(token) ? token : null;
  } catch {
    return null;
  }
}

export function saveToken(code: string, token: string): void {
  try { localStorage.setItem(key(code), token); } catch { /* no storage: the token lives in this page only */ }
}

export function forgetToken(code: string): void {
  try { localStorage.removeItem(key(code)); } catch { /* no storage */ }
}

/** A Guest token in the address fragment, put there by the front page. */
export function tokenFromHash(hash: string): string | null {
  const token = new URLSearchParams(hash.replace(/^#/, '')).get('token');
  return token && TOKEN.test(token) ? token : null;
}
