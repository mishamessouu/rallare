// What the pages know about a Room code and a Join link, and what this
// browser remembers: the Guest token of each Room, and the last name typed.

export const NAME_MAX = 20;
/** Five letters without I, L or O. The server decides if the Room exists. */
const CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ]{5}$/;
const TOKEN = /^[0-9a-f]{32}$/;

/** The path of a Room page, relative to the site root. */
export function roomPath(code: string): string {
  return `r/${code}`;
}

/** The Join link of a Room: the one address every friend opens. */
export function joinLink(code: string): string {
  return new URL(`/${roomPath(code)}`, location.origin).href;
}

/** The Room code in this page's address (`/r/<CODE>`), or null. */
export function codeFromPath(path: string): string | null {
  return cleanCode(/^\/r\/([^/]+)\/?$/i.exec(path)?.[1] ?? '');
}

/** True for a Join link, also a damaged one without a real Room code. */
export function isRoomPath(path: string): boolean {
  return /^\/r(\/|$)/i.test(path);
}

/** The Tutorial, with the way back to the Room it was opened from. */
export function tutorialPath(code: string | null): string {
  return code ? `/tutorial?room=${code}` : '/tutorial';
}

/** The Room code in what a person typed or pasted, a whole Join link too, or null. The full stop of a sentence often comes along. */
export function cleanCode(typed: string): string | null {
  const code = (/\/r\/([^/?#]+)/.exec(typed)?.[1] ?? typed).replace(/[\s.-]/g, '').toUpperCase();
  return CODE.test(code) ? code : null;
}

const NAME_KEY = 'rallare:name';

/** The last name typed in this browser, or an empty string. */
export function loadName(): string {
  try { return (localStorage.getItem(NAME_KEY) ?? '').slice(0, NAME_MAX); } catch { return ''; }
}

export function saveName(name: string): void {
  try { localStorage.setItem(NAME_KEY, name); } catch { /* no storage: this page only */ }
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
