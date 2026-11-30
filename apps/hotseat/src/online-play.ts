// STOP-GAP (issue #42): the Seat page of the online mode. One Player on their
// own screen, so there is no cover. The page holds no hidden state and never
// calls `apply`: it draws the Player view the server sends and sends Actions
// back. Delete it when the Rooms server and the Claytable client land.
import { CARD_COLORS, DEFAULT_RULES, type Action, type Card, type Hand, type PlayerId, type RouteId, type TicketId } from '@rallare/engine';
import { escapeXml as esc, US_MAP } from '@rallare/maps';
import type { SeatState, ServerMessage } from '../online/protocol.js';
import { renderBoard } from './board.js';
import { CARD_NAMES, RULE_ERRORS } from './messages.js';
import { helpLinks, installRulesCard } from './rules-card.js';
import type { Payment } from './payment.js';
import './style.css';
import './online.css';

const CARDS: Card[] = [...CARD_COLORS, 'wild'];
const LOG_LINES = 14;
const BACKOFF_MS = [500, 1000, 2000, 4000, 8000, 10000];
/** Keeps an idle WebSocket open through proxies. The Cloudflare Worker answers "pong" without waking the Game. */
const PING_MS = 30_000;
const MAP = US_MAP;

type Mode = 'tickets' | 'turn' | 'second' | 'claim' | 'wait' | 'ended';

const ui = {
  token: new URLSearchParams(location.search).get('seat') ?? '',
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
  const url = new URL(`ws?seat=${encodeURIComponent(ui.token)}`, location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(url);
  socket = ws;
  ws.onopen = () => { ui.online = true; ui.attempts = 0; render(); };
  ws.onmessage = (e) => {
    if (e.data === 'pong') return;
    let message: ServerMessage;
    try { message = JSON.parse(String(e.data)) as ServerMessage; } catch { return; }
    // Counts server messages, so a test can wait for the answer to a click.
    document.body.dataset.version = String(Number(document.body.dataset.version ?? 0) + 1);
    if (message.type === 'state') receive(message);
    else if (message.type === 'error') {
      ui.error = message.code in RULE_ERRORS ? RULE_ERRORS[message.code as keyof typeof RULE_ERRORS] : 'The server did not understand that.';
      render();
    }
  };
  ws.onclose = () => {
    if (socket !== ws) return;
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

function receive(next: SeatState): void {
  const before = ui.state;
  ui.state = next;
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
  const s = ui.state;
  if (!ui.token) {
    document.body.dataset.screen = 'none';
    app.innerHTML = '<div class="notice"><h1>No Seat</h1><p>Open the link the Host sent you.</p></div>';
    return;
  }
  const banner = ui.online ? '' : `<div class="offline" data-offline>${s ? 'Connection lost. Reconnecting...' : 'Connecting...'}</div>`;
  if (!s) {
    document.body.dataset.screen = 'connecting';
    app.innerHTML = `${banner}<div class="notice"><h1>Rallare</h1><p>${ui.attempts > 3 ? 'Still trying. If this lasts, ask the Host for your link again.' : 'Connecting to your Seat...'}</p></div>`;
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
  return `<div class="end">
    <h1>${winners.length > 1 ? `Shared win: ${esc(winners.join(' and '))}` : `${esc(winners[0] ?? '')} wins`}</h1>
    <p>${s.turns} Turns. Seed ${s.seed}.</p>
    <table class="scores"><thead><tr><th>Rank</th><th>Player</th><th>Routes</th><th>Destination tickets</th><th>Longest line</th><th>Total</th></tr></thead>
      <tbody>${rows}</tbody></table>
    <div class="end-map">${board}</div>
  </div>`;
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
  const el = (e.target as Element).closest<HTMLElement | SVGElement>('[data-action],[data-market],[data-route]');
  if (!el) return;
  const d = el.dataset;
  if (d.route) return clickRoute(d.route);
  if (d.market !== undefined) return send({ type: 'drawMarket', index: Number(d.market) });
  switch (d.action) {
    case 'deck': send({ type: 'drawDeck' }); break;
    case 'draw-tickets': send({ type: 'drawTickets' }); break;
    case 'keep': send({ type: 'keepTickets', ticketIds: [...ui.keep] }); break;
    case 'cancel': ui.selected = null; ui.error = null; render(); break;
    case 'claim': {
      const option = ui.selected ? ui.state?.legal?.payments[ui.selected]?.[ui.choice] : undefined;
      if (ui.selected && option) send({ type: 'claimRoute', routeId: ui.selected, cards: option.cards });
      break;
    }
  }
});

app.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement;
  const d = el.dataset;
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
if (ui.token) connect();
