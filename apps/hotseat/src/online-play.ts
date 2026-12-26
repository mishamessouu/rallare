// STOP-GAP (issues #42, #58): the Room page of the online mode, at
// /r/<Room code>. First the Lobby: a Guest types their name, chooses a
// colour, and gets Ready; the Host starts the Game. Then the table: one
// Player on their own screen, so there is no cover. The page holds no hidden
// state and never calls `apply`: it draws the Player view the server sends
// and sends Actions back. Delete it when the Rooms server and the Claytable
// client land.
import { CARD_COLORS, DEFAULT_RULES, type Action, type Card, type Hand, type PlayerId, type RouteId, type TicketId } from '@rallare/engine';
import { escapeXml as esc, US_MAP } from '@rallare/maps';
import type { ClientMessage, Gone, LobbyErrorCode, LobbyState, SeatState, ServerMessage } from '../online/protocol.js';
import { renderBoard } from './board.js';
import { CARD_NAMES, COLOR_NAMES, GONE, HELP, LOBBY, LOBBY_ERRORS, RULE_ERRORS } from '../../client/src/words.js';
import { helpLinks, installRulesCard } from './rules-card.js';
import { codeFromPath, forgetToken, joinLink, loadToken, NAME_MAX, saveToken, tokenFromHash } from '../../client/src/room-link.js';
import type { Payment } from '../../client/src/table-state.js';
import './style.css';
import './online.css';

const CARDS: Card[] = [...CARD_COLORS, 'wild'];
const LOG_LINES = 14;
const BACKOFF_MS = [500, 1000, 2000, 4000, 8000, 10000];
/** Keeps an idle WebSocket open through proxies. The Cloudflare Worker answers "pong" without waking the Game. */
const PING_MS = 30_000;
const MAP = US_MAP;

type Mode = 'tickets' | 'turn' | 'second' | 'claim' | 'wait' | 'ended';

const code = codeFromPath(location.pathname);
const hashToken = code ? tokenFromHash(location.hash) : null;
if (code && hashToken) saveToken(code, hashToken);
if (location.hash) history.replaceState(null, '', location.pathname);

const ui = {
  code,
  /** This browser's Guest token for this Room: from storage, or from the front page that just created the Room. */
  token: (code ? loadToken(code) : null) ?? hashToken,
  lobby: null as LobbyState | null,
  lobbyError: null as LobbyErrorCode | null,
  gone: code ? null as Gone['reason'] | null : 'noRoom' as Gone['reason'] | null,
  /** True while the end screen shows. It stays until this Guest chooses Play again, even when the Room is back in the Lobby. */
  atEnd: false,
  joinName: '',
  copied: false,
  state: null as SeatState | null,
  error: null as string | null,
  selected: null as RouteId | null,
  choice: 0,
  keep: new Set<TicketId>(),
  keepKey: '',
  /** The hand when this Player's Turn began, to mark new cards. */
  handAtStart: null as Hand | null,
  online: false,
  attempts: 0,
};

const app = document.getElementById('app') as HTMLElement;

// ---- Connection ----

let socket: WebSocket | null = null;

function connect(): void {
  const url = new URL(`/ws?room=${encodeURIComponent(ui.code!)}`, location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(url);
  socket = ws;
  ws.onopen = () => {
    ui.online = true;
    ui.attempts = 0;
    // The Guest token goes in the first message, never in the address, so no log holds it.
    ws.send(JSON.stringify({ type: 'hello', ...(ui.token ? { token: ui.token } : {}) } satisfies ClientMessage));
    render();
  };
  ws.onmessage = (e) => {
    if (e.data === 'pong') return;
    let message: ServerMessage;
    try { message = JSON.parse(String(e.data)) as ServerMessage; } catch { return; }
    // Counts server messages, so a test can wait for the answer to a click.
    document.body.dataset.version = String(Number(document.body.dataset.version ?? 0) + 1);
    switch (message.type) {
      case 'state': receive(message); break;
      case 'lobby': receiveLobby(message); break;
      case 'welcome':
        ui.token = message.token;
        saveToken(ui.code!, message.token);
        break;
      case 'lobbyError': ui.lobbyError = message.code; render(); break;
      case 'gone':
        ui.gone = message.reason;
        if (message.reason !== 'playing') { forgetToken(ui.code!); ui.token = null; }
        render();
        break;
      case 'error':
        ui.error = message.code in RULE_ERRORS ? RULE_ERRORS[message.code as keyof typeof RULE_ERRORS] : 'The server did not understand that.';
        render();
        break;
    }
  };
  ws.onclose = () => {
    if (socket !== ws) return;
    // The Room closed this Connection on purpose: do not knock again.
    if (ui.gone) { socket = null; return; }
    socket = null;
    ui.online = false;
    render();
    const delay = BACKOFF_MS[Math.min(ui.attempts, BACKOFF_MS.length - 1)]!;
    ui.attempts++;
    setTimeout(connect, delay);
  };
}

setInterval(() => {
  if (socket?.readyState === WebSocket.OPEN) socket.send('ping');
}, PING_MS);

function send(action: Action): void {
  if (!socket || socket.readyState !== WebSocket.OPEN) {
    ui.error = 'Not connected. Wait a moment and try again.';
    render();
    return;
  }
  if (ui.error) { ui.error = null; render(); }
  socket.send(JSON.stringify({ type: 'act', action }));
}

/** One Lobby request. A refused request comes back as a Lobby error. */
function sendLobby(message: ClientMessage): void {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  ui.lobbyError = null;
  socket.send(JSON.stringify(message));
}

function receiveLobby(next: LobbyState): void {
  ui.lobby = next;
  // The server does not know this browser's token any more: the Seat is gone.
  if (next.you === null && ui.token) { forgetToken(ui.code!); ui.token = null; }
  if (!ui.atEnd) { ui.state = null; ui.selected = null; ui.error = null; }
  render();
}

function receive(next: SeatState): void {
  const before = ui.state;
  ui.state = next;
  ui.lobby = null;
  ui.atEnd = next.view.phase === 'ended';
  const me = next.view.me;
  const key = me.pendingTickets.join(',');
  if (key !== ui.keepKey) { ui.keepKey = key; ui.keep = new Set(me.pendingTickets); }
  const myTurn = next.legal !== null;
  if (!myTurn || before?.legal === null || before === null) ui.handAtStart = { ...me.hand };
  if (!myTurn && before?.legal) ui.error = null;
  if (ui.selected && !next.legal?.payments[ui.selected]) { ui.selected = null; ui.choice = 0; }
  render();
}

// ---- Render ----

function modeOf(s: SeatState): Mode {
  if (s.view.phase === 'ended') return 'ended';
  if (s.view.me.pendingTickets.length > 0) return 'tickets';
  if (!s.legal) return 'wait';
  if (s.secondDraw) return 'second';
  if (ui.selected) return 'claim';
  return 'turn';
}

function render(): void {
  const focus = rememberFocus();
  draw();
  restoreFocus(focus);
}

function draw(): void {
  const s = ui.state;
  if (ui.gone) {
    const g = GONE[ui.gone];
    document.body.dataset.screen = 'gone';
    document.title = `${g.title} | ${LOBBY.appName}`;
    app.innerHTML = `<div class="notice" data-gone="${ui.gone}"><h1>${esc(g.title)}</h1><p>${esc(g.text)}</p>
      <p><a class="button primary" href="/">${esc(LOBBY.newRoom)}</a></p></div>`;
    return;
  }
  const banner = ui.online ? '' : `<div class="offline" data-offline>${s || ui.lobby ? 'Connection lost. Reconnecting...' : 'Connecting...'}</div>`;
  if (!s && ui.lobby) {
    app.innerHTML = banner + lobbyScreen(ui.lobby);
    return;
  }
  if (!s) {
    document.body.dataset.screen = 'connecting';
    app.innerHTML = `${banner}<div class="notice"><h1>${esc(LOBBY.appName)}</h1><p>${esc(ui.attempts > 3 ? LOBBY.stillTrying : LOBBY.connecting)}</p></div>`;
    return;
  }
  const mode = modeOf(s);
  document.body.dataset.screen = mode === 'ended' ? 'end' : 'table';
  const yours = mode === 'turn' || mode === 'second' || mode === 'claim' || mode === 'tickets';
  document.title = mode === 'ended' ? 'Final scores | Rallare' : yours ? '● Your Turn | Rallare' : `Waiting for ${waitingFor(s)} | Rallare`;
  app.innerHTML = banner + (mode === 'ended' ? endScreen(s) : tableScreen(s, mode));
}

function nameOf(s: SeatState, id: PlayerId): string {
  return s.seats.find((p) => p.id === id)?.name ?? id;
}

function waitingFor(s: SeatState): string {
  if (s.view.phase === 'choosingTickets') {
    const names = s.view.opponents.filter((o) => o.pendingTicketCount > 0).map((o) => o.name);
    return names.length > 0 ? names.join(', ') : 'the others';
  }
  return nameOf(s, s.view.currentPlayer);
}

function tableScreen(s: SeatState, mode: Mode): string {
  const v = s.view;
  const lit = new Set<RouteId>(mode === 'turn' || mode === 'claim' ? Object.keys(s.legal?.payments ?? {}) : []);
  const owners = Object.fromEntries(s.seats.map((p) => [p.id, { color: p.color, initial: p.name.slice(0, 1).toUpperCase(), name: p.name }]));
  const done = new Set(s.completed);
  const toMark = (ids: TicketId[], pending: boolean) => ids.map((id) => ticket(id)).filter((t) => t !== undefined)
    .map((t) => ({ id: t.id, a: t.a, b: t.b, done: done.has(t.id), pending }));
  const tickets = toMark(v.me.tickets, false);
  const board = renderBoard({
    map: MAP, claims: v.claims, owners, lit, dimUnlit: lit.size > 0,
    selected: ui.selected, tickets: [...tickets, ...toMark(v.me.pendingTickets, true)], ticketColor: v.me.color,
  });
  return `<div class="table" data-mode="${mode}" data-me="${s.you}" style="--player:${v.me.color}">
    ${header(s, mode)}
    <div class="layout">
      <section class="map-wrap">${board}</section>
      <aside class="side">
        ${actionPanel(s, mode)}
        ${marketPanel(s, mode)}
        ${handPanel(s)}
        ${ticketPanel(tickets)}
        ${playersPanel(s)}
        ${logPanel(s)}
      </aside>
    </div>
  </div>`;
}

const INSTRUCTIONS: Record<Mode, string> = {
  tickets: 'Choose the Destination tickets you keep.',
  turn: 'Draw 2 Train cards, claim a lit Route, or draw Destination tickets.',
  second: 'Take your second Train card: from the Deck, or a Market card that is not Wild.',
  claim: 'Choose the cards to pay, then claim the Route.',
  wait: '',
  ended: 'The Game is over.',
};

function header(s: SeatState, mode: Mode): string {
  const v = s.view;
  const final = v.finalTurnsLeft !== null && v.phase === 'finalRound'
    ? `<span class="final">Final round: ${v.finalTurnsLeft} ${v.finalTurnsLeft === 1 ? 'Turn' : 'Turns'} left</span>` : '';
  const starting = v.phase === 'choosingTickets' ? '<span class="final">Starting tickets</span>' : '';
  const status = mode === 'wait'
    ? `<span class="waiting" data-status>Waiting for ${esc(waitingFor(s))}</span>`
    : `<span class="your-turn" data-status>${v.phase === 'choosingTickets' ? 'Your choice' : 'Your Turn'}</span>`;
  return `<header class="bar">
    <span class="who"><span class="dot"></span>${esc(v.me.name)}</span>
    ${status}
    <span class="instruction" data-instruction>${INSTRUCTIONS[mode]}</span>
    ${final}${starting}
    ${helpLinks()}
    ${ui.error ? `<span class="error" role="alert" data-error>${esc(ui.error)}</span>` : ''}
  </header>`;
}

function actionPanel(s: SeatState, mode: Mode): string {
  const v = s.view;
  if (mode === 'wait') {
    return `<div class="panel action"><p>Waiting for <strong>${esc(waitingFor(s))}</strong>. This page updates by itself.</p></div>`;
  }
  if (mode === 'tickets') {
    const starting = v.phase === 'choosingTickets';
    const rows = v.me.pendingTickets.map((id) => {
      const t = ticket(id);
      return `<label class="ticket-choice" data-ticket="${id}" data-a="${t?.a}" data-b="${t?.b}">
        <input type="checkbox" data-keep="${id}" ${ui.keep.has(id) ? 'checked' : ''}>
        ${ticketText(id)}</label>`;
    }).join('');
    return `<div class="panel action">
      <h2>${starting ? 'Starting Destination tickets' : 'New Destination tickets'}</h2>
      ${rows}
      <p class="hint">Keep at least ${s.keepAtLeast}. Point at a ticket to see its Cities on the Map.</p>
      <button class="primary" data-action="keep">Keep ${ui.keep.size} ${ui.keep.size === 1 ? 'ticket' : 'tickets'}</button>
    </div>`;
  }
  if (mode === 'claim' && ui.selected) {
    const route = MAP.routes.find((r) => r.id === ui.selected)!;
    const options = s.legal?.payments[route.id] ?? [];
    const points = pointsFor(route.length);
    const rows = options.map((o, i) => `<label class="pay-option">
      <input type="radio" name="pay" data-choice="${i}" ${i === ui.choice ? 'checked' : ''}>
      ${paymentText(o)}</label>`).join('');
    return `<div class="panel action">
      <h2>Claim ${esc(routeName(route.id))}</h2>
      <p>Length ${route.length}, ${route.color === 'grey' ? 'Grey: any one colour' : CARD_NAMES[route.color]}. Scores ${points} ${points === 1 ? 'point' : 'points'} and uses ${route.length} Train ${route.length === 1 ? 'piece' : 'pieces'}.</p>
      <div class="pay-options">${rows}</div>
      <div class="buttons">
        <button class="primary" data-action="claim">Claim this Route</button>
        <button data-action="cancel">Cancel</button>
      </div>
    </div>`;
  }
  const canTickets = s.legal?.drawTickets ?? false;
  return `<div class="panel action">
    <button data-action="draw-tickets" class="${canTickets ? '' : 'not-allowed'}">Draw Destination tickets (${v.ticketPileSize} left)</button>
  </div>`;
}

function marketPanel(s: SeatState, mode: Mode): string {
  const live = mode === 'turn' || mode === 'second';
  const cards = s.view.market.map((c, i) => {
    const ok = live && (s.legal?.market[i] ?? false);
    return `<button class="card ${c}${ok ? '' : ' not-allowed'}" data-market="${i}" ${live ? '' : 'disabled'} title="Take this ${CARD_NAMES[c]} card">${CARD_NAMES[c]}</button>`;
  }).join('');
  const deckOk = live && (s.legal?.deck ?? false);
  return `<div class="panel market">
    <h2>Market ${mode === 'second' ? '<span class="tag">second card</span>' : ''}</h2>
    <div class="cards">${cards}
      <button class="card deck${deckOk ? '' : ' not-allowed'}" data-action="deck" ${live ? '' : 'disabled'} title="Draw the top card of the Deck">Deck<small>${s.view.deckSize}</small></button>
    </div>
  </div>`;
}

function handPanel(s: SeatState): string {
  const me = s.view.me;
  const total = CARDS.reduce((n, c) => n + me.hand[c], 0);
  const chips = CARDS.filter((c) => me.hand[c] > 0).map((c) => {
    const gained = me.hand[c] - (ui.handAtStart?.[c] ?? me.hand[c]);
    return `<span class="card ${c}" data-hand="${c}">${CARD_NAMES[c]}<b>${me.hand[c]}</b>${gained > 0 ? `<i class="new">+${gained} new</i>` : ''}</span>`;
  }).join('');
  return `<div class="panel hand">
    <h2>Your Train cards (${total}) <span class="sub">${me.trainPieces} Train pieces left</span></h2>
    <div class="cards">${chips || '<span class="hint">No Train cards.</span>'}</div>
  </div>`;
}

function ticketPanel(tickets: { id: string; done: boolean }[]): string {
  const rows = tickets.map((t) => {
    const x = ticket(t.id);
    return `<li data-ticket="${t.id}" data-a="${x?.a}" data-b="${x?.b}" class="${t.done ? 'done' : ''}">
    <span class="check">${t.done ? '&#10003;' : ''}</span>${ticketText(t.id)}</li>`;
  }).join('');
  return `<div class="panel tickets">
    <h2>Your Destination tickets</h2>
    <ul>${rows || '<li class="hint">None kept yet.</li>'}</ul>
  </div>`;
}

function playersPanel(s: SeatState): string {
  const v = s.view;
  const rows = s.seats.map((p) => {
    const o = p.id === v.me.id
      ? { score: v.me.routeScore, trains: v.me.trainPieces, cards: CARDS.reduce((n, c) => n + v.me.hand[c], 0), tickets: v.me.tickets.length }
      : (() => {
        const x = v.opponents.find((q) => q.id === p.id)!;
        return { score: x.routeScore, trains: x.trainPieces, cards: x.handSize, tickets: x.ticketCount };
      })();
    const turn = v.currentPlayer === p.id && v.phase !== 'choosingTickets';
    return `<tr class="${turn ? 'turn' : ''}" data-seat="${p.id}"><td><span class="dot" style="background:${p.color}"></span>${esc(p.name)}<span class="online ${p.connected ? 'on' : ''}" title="${p.connected ? 'Connected' : 'Not connected'}"></span>${turn ? ' <small>(Turn)</small>' : ''}</td>
      <td>${o.score}</td><td>${o.trains}</td><td>${o.cards}</td><td>${o.tickets}</td><td>${s.lines[p.id] ?? 0}</td></tr>`;
  }).join('');
  return `<div class="panel players">
    <table><thead><tr><th>Player</th><th title="Route points so far">Points</th><th title="Train pieces left">Trains</th><th title="Train cards in hand">Cards</th><th title="Destination tickets kept">Tickets</th><th title="Longest line">Line</th></tr></thead>
    <tbody>${rows}</tbody></table>
  </div>`;
}

function logPanel(s: SeatState): string {
  const colors = new Map(s.seats.map((p) => [p.id, p.color]));
  const lines = s.log.slice(-LOG_LINES).reverse().map((l) =>
    `<li><span class="dot" style="background:${l.player ? colors.get(l.player) : 'transparent'}"></span>${esc(l.text)}</li>`).join('');
  return `<div class="panel log"><h2>What happened</h2><ul>${lines || '<li class="hint">Nothing yet.</li>'}</ul></div>`;
}

function endScreen(s: SeatState): string {
  const scores = (s.final ?? []).slice().sort((a, b) => a.rank - b.rank);
  const rows = scores.map((x) => {
    const p = s.seats.find((q) => q.id === x.player)!;
    const tickets = [
      ...x.ticketsCompleted.map((id) => `<li class="done">&#10003; ${ticketText(id)}</li>`),
      ...x.ticketsFailed.map((id) => `<li class="failed">&#10007; ${ticketText(id)}</li>`),
    ].join('');
    return `<tr data-rank="${x.rank}"><td class="rank">${x.rank}</td>
      <td><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</td>
      <td>${x.routePoints}</td>
      <td>${x.ticketPoints > 0 ? `+${x.ticketPoints}` : x.ticketPoints}<ul class="ticket-results">${tickets}</ul></td>
      <td>${x.longestLine}${x.longestLineBonus ? ` <strong>+${x.longestLineBonus}</strong>` : ''}</td>
      <td class="total">${x.total}</td></tr>`;
  }).join('');
  const owners = Object.fromEntries(s.seats.map((p) => [p.id, { color: p.color, initial: p.name.slice(0, 1).toUpperCase(), name: p.name }]));
  const board = renderBoard({ map: MAP, claims: s.view.claims, owners, lit: new Set(), dimUnlit: false, selected: null, tickets: [], ticketColor: '#000' });
  const winners = scores.filter((x) => x.rank === 1).map((x) => nameOf(s, x.player));
  const back = ui.lobby ? `<p class="hint" data-back>${esc(LOBBY.backInLobby)}</p>` : '';
  return `<div class="end">
    <div class="end-head">
      <div>
        <h1>${winners.length > 1 ? `Shared win: ${esc(winners.join(' and '))}` : `${esc(winners[0] ?? '')} wins`}</h1>
        <p>${s.turns} Turns. Seed ${s.seed}.</p>
      </div>
      <div class="again">${back}<button class="primary big" data-action="again">${esc(LOBBY.playAgain)}</button></div>
    </div>
    <table class="scores"><thead><tr><th>Rank</th><th>Player</th><th>Routes</th><th>Destination tickets</th><th>Longest line</th><th>Total</th></tr></thead>
      <tbody>${rows}</tbody></table>
    <div class="end-map">${board}</div>
  </div>`;
}

// ---- Lobby ----

function lobbyScreen(l: LobbyState): string {
  document.title = `${LOBBY.roomTitle(l.code)} | ${LOBBY.appName}`;
  const me = l.seats.find((x) => x.id === l.you);
  if (!me) {
    document.body.dataset.screen = 'join';
    return joinScreen(l);
  }
  document.body.dataset.screen = 'lobby';
  const isHost = l.you === l.host;
  const rows = l.seats.map((x) => seatRow(l, x.id === l.you, isHost, x)).join('');
  const free = Array.from({ length: l.maxSeats - l.seats.length }, () =>
    `<li class="seat empty"><span class="seat-dot"></span><span class="seat-name">${esc(LOBBY.emptySeat)}</span></li>`).join('');
  const others = l.seats.filter((x) => x.id !== l.host);
  const notReady = others.filter((x) => !x.ready).map((x) => x.name);
  const host = l.seats.find((x) => x.id === l.host);
  let status: string;
  let canStart = false;
  if (l.seats.length < l.minPlayers) status = LOBBY.needPlayers(l.minPlayers);
  else if (notReady.length > 0) status = LOBBY.needReady(listNames(notReady));
  else { status = isHost ? LOBBY.canStart : LOBBY.waitHost(host?.name ?? ''); canStart = isHost; }
  const colours = l.colors.map((c) => {
    const owner = l.seats.find((x) => x.color === c && x.id !== l.you);
    const name = COLOR_NAMES[c] ?? c;
    const label = owner ? LOBBY.colourTaken(name, owner.name) : name;
    return `<button type="button" class="swatch-button${c === me.color ? ' chosen' : ''}" data-color="${c}" style="--swatch:${c}"
      ${owner ? 'disabled' : ''} aria-pressed="${c === me.color}" title="${esc(label)}"><span class="swatch"></span>${esc(name)}</button>`;
  }).join('');
  const action = isHost
    ? `<button class="primary big" data-action="start" ${canStart ? '' : 'disabled'}>${esc(LOBBY.start)}</button>`
    : `<button class="big ${me.ready ? '' : 'primary'}" data-action="ready" data-ready="${!me.ready}" aria-pressed="${me.ready}">${esc(me.ready ? LOBBY.setNotReady : LOBBY.setReady)}</button>`;
  return `<div class="lobby" style="--player:${me.color}" data-me="${me.id}">
    <header class="lobby-head">
      <h1>${esc(LOBBY.roomTitle(l.code))}</h1>
      <span class="seat-count" data-seat-count>${esc(LOBBY.seatCount(l.seats.length, l.maxSeats))}</span>
      ${helpLinks()}
    </header>
    <section class="invite">
      <label class="field"><span>${esc(LOBBY.joinLink)}</span>
        <span class="invite-row">
          <input type="text" readonly value="${esc(joinLink(l.code))}" data-join-link>
          <button type="button" data-action="copy" title="${esc(LOBBY.copyTitle)}" aria-label="${esc(LOBBY.copyTitle)}">${esc(ui.copied ? LOBBY.copied : LOBBY.copy)}</button>
        </span></label>
      <p class="hint">${esc(LOBBY.joinLinkHint)}</p>
    </section>
    <ol class="seats-list">${rows}${free}</ol>
    <section class="me-panel">
      <form data-form="name" class="field-row">
        <label class="field"><span>${esc(LOBBY.name)}</span>
          <input type="text" data-my-name value="${esc(me.name)}" maxlength="${NAME_MAX}" autocomplete="nickname"></label>
      </form>
      <div class="field"><span>${esc(LOBBY.colour)}</span><div class="swatches">${colours}</div></div>
    </section>
    ${ui.lobbyError ? `<p class="error" role="alert" data-lobby-error>${esc(LOBBY_ERRORS[ui.lobbyError])}</p>` : ''}
    <footer class="lobby-foot">
      <p class="lobby-status" data-lobby-status>${esc(status)}</p>
      <div class="buttons">
        ${isHost ? '' : `<button type="button" class="quiet" data-action="leave">${esc(LOBBY.leave)}</button>`}
        ${action}
      </div>
    </footer>
  </div>`;
}

function seatRow(l: LobbyState, mine: boolean, isHost: boolean, x: LobbyState['seats'][number]): string {
  const host = x.id === l.host;
  const ready = host || x.ready;
  return `<li class="seat${mine ? ' mine' : ''}${ready ? ' ready' : ''}" data-seat="${x.id}" style="--seat:${x.color}">
    <span class="seat-dot"></span>
    <span class="seat-name">${esc(x.name)}${mine ? ` <small>(${esc(LOBBY.you)})</small>` : ''}</span>
    ${host ? `<span class="badge">${esc(LOBBY.host)}</span>` : ''}
    <span class="online ${x.connected ? 'on' : ''}" title="${esc(x.connected ? LOBBY.connected : LOBBY.notConnected)}"></span>
    <span class="seat-ready" data-ready-state="${ready}">${ready ? '&#10003; ' : ''}${esc(ready ? LOBBY.ready : LOBBY.notReady)}</span>
    ${isHost && !host ? `<button type="button" class="quiet small" data-remove="${x.id}" title="${esc(LOBBY.removeTitle(x.name))}">${esc(LOBBY.remove)}</button>` : ''}
  </li>`;
}

function joinScreen(l: LobbyState): string {
  const full = l.seats.length >= l.maxSeats;
  const rows = l.seats.map((x) => `<li class="seat" style="--seat:${x.color}"><span class="seat-dot"></span><span class="seat-name">${esc(x.name)}</span>
    ${x.id === l.host ? `<span class="badge">${esc(LOBBY.host)}</span>` : ''}</li>`).join('');
  return `<div class="lobby join">
    <header class="lobby-head">
      <h1>${esc(LOBBY.joinTitle(l.code))}</h1>
      <span class="seat-count" data-seat-count>${esc(LOBBY.seatCount(l.seats.length, l.maxSeats))}</span>
    </header>
    <ol class="seats-list">${rows}</ol>
    ${full ? `<p class="error" role="alert">${esc(LOBBY_ERRORS.roomFull)}</p>` : `
    <p>${esc(LOBBY.joinIntro)}</p>
    <form data-form="join" class="field-row">
      <label class="field"><span>${esc(LOBBY.yourName)}</span>
        <input type="text" data-join-name value="${esc(ui.joinName)}" maxlength="${NAME_MAX}" autocomplete="nickname" required></label>
      <button class="primary big" type="submit">${esc(LOBBY.join)}</button>
    </form>`}
    <a class="learn-link" href="tutorial.html" target="_blank" rel="noopener" data-learn>${esc(HELP.learn)}</a>
    ${ui.lobbyError ? `<p class="error" role="alert" data-lobby-error>${esc(LOBBY_ERRORS[ui.lobbyError])}</p>` : ''}
  </div>`;
}

function listNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

async function copyLink(): Promise<void> {
  const input = app.querySelector<HTMLInputElement>('[data-join-link]');
  if (!input) return;
  input.select();
  try {
    await navigator.clipboard.writeText(input.value);
    ui.copied = true;
    render();
    setTimeout(() => { ui.copied = false; render(); }, 2500);
  } catch { /* no clipboard: the link stays selected to copy by hand */ }
}

/** A Lobby update redraws the page. Keep the text field the Guest is typing in, with its text and cursor. */
function rememberFocus(): { key: string; value: string; start: number | null; end: number | null } | null {
  const el = document.activeElement;
  if (!(el instanceof HTMLInputElement) || el.type !== 'text') return null;
  const key = Object.keys(el.dataset)[0];
  return key ? { key, value: el.value, start: el.selectionStart, end: el.selectionEnd } : null;
}

function restoreFocus(focus: ReturnType<typeof rememberFocus>): void {
  if (!focus) return;
  const attr = focus.key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  const el = app.querySelector<HTMLInputElement>(`input[data-${attr}]`);
  if (!el) return;
  if (!el.readOnly) el.value = focus.value;
  el.focus();
  try { el.setSelectionRange(focus.start, focus.end); } catch { /* not a text field */ }
}

// ---- Helpers ----

function ticket(id: TicketId) {
  return MAP.tickets.find((t) => t.id === id);
}

function cityName(id: string): string {
  return MAP.cities.find((c) => c.id === id)?.name ?? id;
}

function routeName(id: RouteId): string {
  const r = MAP.routes.find((x) => x.id === id);
  return r ? `${cityName(r.a)} to ${cityName(r.b)}` : id;
}

function pointsFor(length: number): number {
  // Public rule numbers, only for the label. The server scores.
  return DEFAULT_RULES.routePoints[length] ?? 0;
}

function ticketText(id: TicketId): string {
  const t = ticket(id);
  if (!t) return esc(id);
  return `<span class="ticket-name">${esc(cityName(t.a))} to ${esc(cityName(t.b))}</span> <span class="pts">${t.points}</span>`;
}

function paymentText(p: Payment): string {
  const parts: string[] = [];
  if (p.color && p.colorCount > 0) parts.push(`<span class="card small ${p.color}">${p.colorCount} ${CARD_NAMES[p.color]}</span>`);
  if (p.wild > 0) parts.push(`<span class="card small wild">${p.wild} Wild</span>`);
  return parts.join(' + ');
}

// ---- Input ----

function clickRoute(routeId: RouteId): void {
  const s = ui.state;
  if (!s) return;
  const mode = modeOf(s);
  if (mode !== 'turn' && mode !== 'claim') {
    ui.error = mode === 'wait' ? RULE_ERRORS.notYourTurn : mode === 'second' ? RULE_ERRORS.drawInProgress
      : mode === 'tickets' ? RULE_ERRORS.ticketsPending : null;
  } else if (s.legal?.payments[routeId]) {
    ui.selected = routeId;
    ui.choice = 0;
    ui.error = null;
  } else if (s.view.claims[routeId]) {
    ui.error = RULE_ERRORS.routeAlreadyClaimed;
  } else {
    const code = s.legal?.why[routeId];
    ui.error = code ? RULE_ERRORS[code] : null;
  }
  render();
}

app.addEventListener('click', (e) => {
  const el = (e.target as Element).closest<HTMLElement | SVGElement>('[data-action],[data-market],[data-route],[data-color],[data-remove]');
  if (!el) return;
  const d = el.dataset;
  if (d.color) return sendLobby({ type: 'color', color: d.color });
  if (d.remove) return sendLobby({ type: 'remove', seat: d.remove });
  if (d.route) return clickRoute(d.route);
  if (d.market !== undefined) return send({ type: 'drawMarket', index: Number(d.market) });
  switch (d.action) {
    case 'deck': send({ type: 'drawDeck' }); break;
    case 'draw-tickets': send({ type: 'drawTickets' }); break;
    case 'keep': send({ type: 'keepTickets', ticketIds: [...ui.keep] }); break;
    case 'cancel': ui.selected = null; ui.error = null; render(); break;
    case 'again':
      // Back to the Lobby of this Room, with the same Guests. The first Guest to choose it moves the Room.
      ui.atEnd = false;
      if (ui.lobby) { ui.state = null; render(); }
      sendLobby({ type: 'again' });
      break;
    case 'ready': sendLobby({ type: 'ready', ready: d.ready === 'true' }); break;
    case 'start': sendLobby({ type: 'start' }); break;
    case 'leave': sendLobby({ type: 'leave' }); break;
    case 'copy': void copyLink(); break;
    case 'claim': {
      const option = ui.selected ? ui.state?.legal?.payments[ui.selected]?.[ui.choice] : undefined;
      if (ui.selected && option) send({ type: 'claimRoute', routeId: ui.selected, cards: option.cards });
      break;
    }
  }
});

app.addEventListener('submit', (e) => {
  e.preventDefault();
  const form = (e.target as HTMLElement).dataset.form;
  const input = (e.target as HTMLElement).querySelector<HTMLInputElement>('input[type=text]');
  if (form === 'join' && input) sendLobby({ type: 'join', name: input.value });
  if (form === 'name' && input) sendLobby({ type: 'name', name: input.value });
});

app.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.dataset.joinName !== undefined) ui.joinName = el.value;
});

app.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement;
  const d = el.dataset;
  // A new name counts when the field loses focus, as well as on Enter.
  if (d.myName !== undefined) {
    if (el.value.trim() !== ui.lobby?.seats.find((x) => x.id === ui.lobby?.you)?.name) sendLobby({ type: 'name', name: el.value });
    return;
  }
  if (d.keep !== undefined) {
    if (el.checked) ui.keep.add(d.keep); else ui.keep.delete(d.keep);
    render();
  } else if (d.choice !== undefined) {
    ui.choice = Number(d.choice);
  }
});

// Point at a Destination ticket to light up its two Cities on the Map.
app.addEventListener('mouseover', (e) => {
  const el = (e.target as Element).closest<HTMLElement>('[data-ticket]');
  if (!el) return;
  const { ticket: id, a, b } = el.dataset;
  for (const node of app.querySelectorAll(`[data-city="${a}"],[data-city="${b}"],[data-label="${a}"],[data-label="${b}"],[data-ticket-line="${id}"]`)) {
    node.classList.add('hl');
  }
});
app.addEventListener('mouseout', (e) => {
  if (!(e.target as Element).closest('[data-ticket]')) return;
  for (const node of app.querySelectorAll('.hl')) node.classList.remove('hl');
});

installRulesCard();
render();
if (ui.code) connect();
