// STOP-GAP (issue #42): the Host page of the online mode. It creates a Game
// on the server and lists one secret Seat link per Player to copy and send.
// Delete it when the Rooms server (apps/server) lands.
import { escapeXml as esc, US_MAP } from '@rallare/maps';
import type { HostLinks } from '../online/protocol.js';
import './style.css';
import './online.css';

const PLAYER_COLORS = [
  { name: 'Teal', value: '#0f9d9a' },
  { name: 'Pink', value: '#e0569b' },
  { name: 'Brown', value: '#8b5a2b' },
  { name: 'Lime', value: '#8cc63f' },
  { name: 'Slate', value: '#5b6b8c' },
];

const ui = {
  seats: PLAYER_COLORS.slice(0, 4).map((c, i) => ({ on: i < 3, name: '', color: c.value })),
  seed: Math.floor(Math.random() * 1_000_000),
  error: null as string | null,
  busy: false,
  links: null as HostLinks | null,
  /** True once the server shows that it serves the 3D Board (apps/client). Until then the links open the 2D board. */
  board3d: false,
};

/** A Seat link opens the 3D Board at `board`, the 2D board at `play`. Both take the same `?seat=` token. */
function boardPath(path: string): string {
  return path.replace(/^play\?/, 'board?');
}

const app = document.getElementById('app') as HTMLElement;

function render(): void {
  document.body.dataset.screen = ui.links ? 'links' : 'start';
  app.innerHTML = ui.links ? linksScreen(ui.links) : startScreen();
}

function startScreen(): string {
  const rows = ui.seats.map((s, i) => `
    <div class="seat-row">
      <label><input type="checkbox" data-seat-on="${i}" ${s.on ? 'checked' : ''}> Plays</label>
      <input type="text" data-seat-name="${i}" value="${esc(s.name)}" placeholder="Player ${i + 1}" maxlength="14">
      <select data-seat-color="${i}">
        ${PLAYER_COLORS.map((c) => `<option value="${c.value}" ${c.value === s.color ? 'selected' : ''}>${c.name}</option>`).join('')}
      </select>
      <span class="swatch" style="background:${s.color}"></span>
    </div>`).join('');
  return `<div class="start">
    <h1>Rallare: online</h1>
    <p>Two to four Players, each on their own screen. The ${esc(US_MAP.name)} Map, the real rules.
    You get one secret link per Player. Send each Player their own link.</p>
    <div class="seats">${rows}</div>
    <div class="seed-row">
      <label>Seed <input type="number" data-seed value="${ui.seed}"></label>
    </div>
    ${ui.error ? `<p class="error" role="alert">${esc(ui.error)}</p>` : ''}
    <button class="primary big" data-action="create" ${ui.busy ? 'disabled' : ''}>Create the Game</button>
  </div>`;
}

function linksScreen(links: HostLinks): string {
  const rows = links.seats.map((s) => {
    const flat = new URL(s.path, location.href).href;
    const url = ui.board3d ? new URL(boardPath(s.path), location.href).href : flat;
    return `<div class="link-row" data-player="${s.player}">
      <span class="dot" style="background:${s.color}"></span>
      <strong>${esc(s.name)}</strong>
      <span class="online ${s.connected ? 'on' : ''}" title="${s.connected ? 'Connected' : 'Not connected'}"></span>
      <input type="text" readonly value="${esc(url)}" data-link="${s.player}">
      <button data-copy="${s.player}">Copy</button>
      <a href="${esc(url)}" target="_blank" rel="noopener">Open</a>
      ${ui.board3d ? `<a href="${esc(flat)}" target="_blank" rel="noopener" data-link2d="${s.player}" title="The flat board, if the 3D board does not run on this computer">2D board</a>` : ''}
    </div>`;
  }).join('');
  return `<div class="start links">
    <h1>Send each Player their link</h1>
    <p>Each link is a secret Seat. Anyone with a link plays that Seat, so send it only to that Player.
    Keep this page: its address shows these links again. Seed ${links.seed}.</p>
    ${ui.board3d ? '<p>Each link opens the 3D board. If it does not run on a computer, that Player can use the 2D board link: it is the same Seat.</p>' : ''}
    ${rows}
  </div>`;
}

async function create(): Promise<void> {
  const chosen = ui.seats.filter((s) => s.on);
  if (chosen.length < 2 || chosen.length > 4) return fail('Choose 2 to 4 Players.');
  if (new Set(chosen.map((s) => s.color)).size !== chosen.length) return fail('Each Player needs a different colour.');
  if (!Number.isSafeInteger(ui.seed)) return fail('The Seed must be a whole number.');
  ui.busy = true;
  render();
  try {
    const res = await fetch('api/games', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ seats: chosen.map((s) => ({ name: s.name, color: s.color })), seed: ui.seed }),
    });
    const body = await res.json() as HostLinks | { error: string };
    ui.busy = false;
    if ('error' in body) return fail(body.error);
    ui.links = body;
    ui.error = null;
    history.replaceState(null, '', `?host=${body.hostToken}`);
    render();
  } catch {
    ui.busy = false;
    fail('The server did not answer. Try again.');
  }
}

function fail(message: string): void {
  ui.error = message;
  render();
}

/** Load the links again for this Host token, to show who is connected. */
async function refresh(token: string): Promise<void> {
  try {
    const res = await fetch(`api/host?token=${encodeURIComponent(token)}`);
    if (!res.ok) return;
    const links = await res.json() as HostLinks;
    const focused = document.activeElement;
    if (ui.links && focused instanceof HTMLInputElement && focused.dataset.link) {
      // Do not redraw under a selection: only update the dots.
      for (const s of links.seats) app.querySelector(`[data-player="${s.player}"] .online`)?.classList.toggle('on', s.connected);
      ui.links = links;
      return;
    }
    ui.links = links;
    render();
  } catch { /* the next refresh tries again */ }
}

app.addEventListener('click', (e) => {
  const el = (e.target as Element).closest<HTMLElement>('[data-action],[data-copy]');
  if (!el) return;
  if (el.dataset.action === 'create') void create();
  if (el.dataset.copy) {
    const input = app.querySelector<HTMLInputElement>(`[data-link="${el.dataset.copy}"]`);
    if (!input) return;
    input.select();
    void navigator.clipboard?.writeText(input.value).then(() => { el.textContent = 'Copied'; }).catch(() => {});
  }
});

app.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement;
  const d = el.dataset;
  if (d.seatOn !== undefined) ui.seats[Number(d.seatOn)]!.on = el.checked;
  else if (d.seatColor !== undefined) { ui.seats[Number(d.seatColor)]!.color = el.value; render(); }
});

app.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.dataset.seatName !== undefined) ui.seats[Number(el.dataset.seatName)]!.name = el.value;
  if (el.dataset.seed !== undefined) ui.seed = Number(el.value);
});

/** Ask once whether this server serves the 3D Board. */
async function detectBoard(): Promise<void> {
  try {
    const res = await fetch('board', { cache: 'no-store' });
    ui.board3d = res.ok && (res.headers.get('content-type') ?? '').includes('text/html');
  } catch {
    ui.board3d = false;
  }
  if (ui.links) render();
}

const hostToken = new URLSearchParams(location.search).get('host');
render();
void detectBoard();
if (hostToken) void refresh(hostToken);
setInterval(() => {
  const token = ui.links?.hostToken ?? hostToken;
  if (token) void refresh(token);
}, 5000);
