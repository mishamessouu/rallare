// STOP-GAP (issues #42, #58): the front page of the online mode. The person
// who creates a Room is its Host. The page asks the server for a Room, keeps
// the Host's own Guest token, and opens the Room page, where the Lobby shows
// the Join link to send. Delete it when the Rooms server (apps/server) lands.
import { escapeXml as esc } from '@rallare/maps';
import type { Created } from '../online/protocol.js';
import { HELP, LOBBY, LOBBY_ERRORS } from '../../client/src/words.js';
import { NAME_MAX, ROOM_CODE_LENGTH, roomPath, saveToken } from '../../client/src/room-link.js';
import './style.css';
import './online.css';

type ErrorCode = keyof typeof LOBBY_ERRORS;

const ui = {
  name: '',
  code: '',
  error: null as ErrorCode | null,
  busy: false,
};

const app = document.getElementById('app') as HTMLElement;

function render(): void {
  document.body.dataset.screen = 'front';
  document.title = LOBBY.frontTitle;
  app.innerHTML = `<div class="start front">
    <h1>${esc(LOBBY.frontTitle)}</h1>
    <p>${esc(LOBBY.frontIntro)}</p>
    <p class="hint">${esc(LOBBY.frontSteps)}</p>
    <a class="learn-link" href="tutorial.html" data-learn>${esc(HELP.learn)}</a>
    <form data-form="create" class="field-row">
      <label class="field"><span>${esc(LOBBY.yourName)}</span>
        <input type="text" data-name value="${esc(ui.name)}" maxlength="${NAME_MAX}" autocomplete="nickname" required></label>
      <button class="primary big" type="submit" ${ui.busy ? 'disabled' : ''}>${esc(ui.busy ? LOBBY.creating : LOBBY.create)}</button>
    </form>
    ${ui.error ? `<p class="error" role="alert" data-error>${esc(LOBBY_ERRORS[ui.error])}</p>` : ''}
    <form data-form="go" class="field-row code-row">
      <label class="field"><span>${esc(LOBBY.haveCode)}</span>
        <input type="text" data-code value="${esc(ui.code)}" maxlength="${ROOM_CODE_LENGTH}" placeholder="${esc(LOBBY.codeLabel)}" autocapitalize="characters" spellcheck="false"></label>
      <button type="submit">${esc(LOBBY.go)}</button>
    </form>
  </div>`;
}

async function create(): Promise<void> {
  if (ui.busy) return;
  ui.busy = true;
  ui.error = null;
  render();
  try {
    const res = await fetch('api/rooms', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: ui.name }),
    });
    const body = await res.json() as Created | { error: ErrorCode };
    if ('error' in body) {
      ui.busy = false;
      ui.error = body.error in LOBBY_ERRORS ? body.error : 'noAnswer';
      return render();
    }
    saveToken(body.code, body.token);
    // The fragment carries the token to the Room page when the browser keeps no storage. It never reaches a server.
    location.assign(`${roomPath(body.code)}#token=${body.token}`);
  } catch {
    ui.busy = false;
    ui.error = 'noAnswer';
    render();
  }
}

app.addEventListener('submit', (e) => {
  e.preventDefault();
  const form = (e.target as HTMLElement).dataset.form;
  if (form === 'create') void create();
  if (form === 'go') {
    const code = ui.code.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) { ui.error = 'badCode'; render(); return; }
    location.assign(roomPath(code));
  }
});

app.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.dataset.name !== undefined) ui.name = el.value;
  if (el.dataset.code !== undefined) ui.code = el.value;
});

render();
