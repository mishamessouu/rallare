// The hot-seat table: two to four people play one Game on one screen.
// Screens: start, cover (between Turns), table, end. The table renders one
// Player view at a time; every rule question goes to `apply` through the Host.
import { CARD_COLORS, score, type Action, type Card, type Hand, type PlayerId, type PlayerView, type RouteId, type SeatConfig, type TicketId } from '@rallare/engine';
import { escapeXml as esc, US_MAP } from '@rallare/maps';
import { renderBoard } from './board.js';
import { Host } from '../../client/src/local/host.js';
import { CARD_NAMES, HELP, RULE_ERRORS } from '../../client/src/words.js';
import { bestTry, paymentOptions } from '../../client/src/local/payment.js';
import type { Payment } from '../../client/src/table-state.js';
import { helpLinks, installRulesCard } from './rules-card.js';
import './style.css';

const PLAYER_COLORS = [
  { name: 'Teal', value: '#0f9d9a' },
  { name: 'Pink', value: '#e0569b' },
  { name: 'Brown', value: '#8b5a2b' },
  { name: 'Lime', value: '#8cc63f' },
  { name: 'Slate', value: '#5b6b8c' },
];
const CARDS: Card[] = [...CARD_COLORS, 'wild'];
const LOG_LINES = 14;

type Screen =
  | { kind: 'start' }
  | { kind: 'cover'; player: PlayerId }
  | { kind: 'table'; player: PlayerId; over: boolean }
  | { kind: 'end' };

interface Ui {
  screen: Screen;
  host: Host | null;
  error: string | null;
  selected: RouteId | null;
  choice: number;
  /** The Player's hand when the cover came off, to mark new cards. */
  handAtStart: Hand | null;
  keep: Set<TicketId>;
  /** True after the first Train card of a Turn, while the second is still to come. */
  secondDraw: boolean;
  startedAt: number;
  seats: { on: boolean; name: string; color: string }[];
  seed: number;
}

const ui: Ui = {
  screen: { kind: 'start' },
  host: null,
  error: null,
  selected: null,
  choice: 0,
  handAtStart: null,
  keep: new Set(),
  secondDraw: false,
  startedAt: 0,
  seats: PLAYER_COLORS.slice(0, 4).map((c, i) => ({ on: i < 3, name: '', color: c.value })),
  seed: randomSeed(),
};

const app = document.getElementById('app') as HTMLElement;

function randomSeed(): number {
  return Math.floor(Math.random() * 1_000_000);
}

function render(): void {
  document.body.dataset.screen = ui.screen.kind;
  switch (ui.screen.kind) {
    case 'start': app.innerHTML = startScreen(); document.title = 'Rallare hot seat'; break;
    case 'cover': app.innerHTML = coverScreen(ui.screen.player); break;
    case 'table': app.innerHTML = tableScreen(ui.screen.player, ui.screen.over); break;
    case 'end': app.innerHTML = endScreen(); document.title = 'Final scores | Rallare'; break;
  }
}

// ---- Start ----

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
    <h1>Rallare: hot seat</h1>
    <p>Two to four Players share this screen. The ${esc(US_MAP.name)} Map, the real rules.</p>
    <a class="learn-link" href="tutorial.html" data-learn>${esc(HELP.learn)}</a>
    <div class="seats">${rows}</div>
    <div class="seed-row">
      <label>Seed <input type="number" data-seed value="${ui.seed}"></label>
      <button data-action="new-seed">New Seed</button>
    </div>
    ${ui.error ? `<p class="error" role="alert">${esc(ui.error)}</p>` : ''}
    <button class="primary big" data-action="start">Start</button>
  </div>`;
}

function startGame(): void {
  const chosen = ui.seats.map((s, i) => ({ ...s, i })).filter((s) => s.on);
  if (chosen.length < 2 || chosen.length > 4) return fail('Choose 2 to 4 Players.');
  if (new Set(chosen.map((s) => s.color)).size !== chosen.length) return fail('Each Player needs a different colour.');
  const seats: SeatConfig[] = chosen.map((s) => ({ id: `p${s.i + 1}`, name: s.name.trim() || `Player ${s.i + 1}`, color: s.color }));
  if (!Number.isSafeInteger(ui.seed)) return fail('The Seed must be a whole number.');
  ui.host = new Host(US_MAP, seats, ui.seed);
  ui.startedAt = Date.now();
  ui.error = null;
  passOn();
}

function fail(message: string): void {
  ui.error = message;
  render();
}

// ---- Cover ----

/** Show the cover for whoever acts next, or the end screen. */
function passOn(): void {
  const host = ui.host as Host;
  const state = host.state;
  ui.selected = null;
  ui.error = null;
  if (state.phase === 'ended') {
    ui.screen = { kind: 'end' };
  } else if (state.phase === 'choosingTickets') {
    // Starting tickets: each Player in seat order, behind the cover.
    const next = state.players.find((p) => host.view(p.id).me.pendingTickets.length > 0);
    ui.screen = { kind: 'cover', player: next?.id ?? host.view(state.players[0]!.id).currentPlayer };
  } else {
    ui.screen = { kind: 'cover', player: host.view(state.players[0]!.id).currentPlayer };
  }
  render();
}

function coverScreen(player: PlayerId): string {
  const host = ui.host as Host;
  const me = host.view(player).me;
  document.title = `Pass to ${me.name} | Rallare`;
  const starting = host.state.phase === 'choosingTickets';
  return `<div class="cover" style="--player:${me.color}">
    <div class="cover-card">
      <p class="cover-small">${starting ? 'Starting Destination tickets' : 'Next Turn'}</p>
      <h1>Pass to ${esc(me.name)}</h1>
      <p>Everyone else, look away.</p>
      <button class="primary big" data-action="reveal">I am ${esc(me.name)}: show my cards</button>
    </div>
  </div>`;
}

function reveal(player: PlayerId): void {
  const me = (ui.host as Host).view(player).me;
  ui.screen = { kind: 'table', player, over: false };
  ui.handAtStart = { ...me.hand };
  ui.keep = new Set(me.pendingTickets);
  ui.secondDraw = false;
  ui.selected = null;
  ui.error = null;
  render();
}

// ---- Table ----

type Mode = 'tickets' | 'turn' | 'second' | 'claim' | 'over' | 'ended';

function modeOf(v: PlayerView, over: boolean): Mode {
  if (v.phase === 'ended') return 'ended';
  if (over) return 'over';
  if (v.me.pendingTickets.length > 0) return 'tickets';
  if (ui.secondDraw) return 'second';
  if (ui.selected) return 'claim';
  return 'turn';
}

function tableScreen(player: PlayerId, over: boolean): string {
  const host = ui.host as Host;
  const v = host.view(player);
  const mode = modeOf(v, over);
  document.title = `${v.me.name}'s Turn | Rallare`;
  const lit = new Set<RouteId>();
  if (mode === 'turn' || mode === 'claim') {
    for (const r of host.state.map.routes) if (paymentOptions(host.state, player, r).length > 0) lit.add(r.id);
  }
  const owners = Object.fromEntries(host.state.players.map((p) => [p.id, { color: p.color, initial: p.name.slice(0, 1).toUpperCase(), name: p.name }]));
  const done = new Set(score(host.state).find((s) => s.player === player)?.ticketsCompleted ?? []);
  const toMark = (ids: TicketId[], pending: boolean) => ids.map((id) => ticket(id)).filter((t) => t !== undefined)
    .map((t) => ({ id: t.id, a: t.a, b: t.b, done: done.has(t.id), pending }));
  const tickets = toMark(v.me.tickets, false);
  const board = renderBoard({
    map: host.state.map, claims: v.claims, owners, lit, dimUnlit: lit.size > 0,
    selected: ui.selected, tickets: [...tickets, ...toMark(v.me.pendingTickets, true)], ticketColor: v.me.color,
  });
  return `<div class="table" data-mode="${mode}" style="--player:${v.me.color}">
    ${header(v, mode)}
    <div class="layout">
      <section class="map-wrap">${board}</section>
      <aside class="side">
        ${actionPanel(v, mode, player)}
        ${marketPanel(v, mode, player)}
        ${handPanel(v)}
        ${ticketPanel(tickets)}
        ${playersPanel(v)}
        ${logPanel()}
      </aside>
    </div>
  </div>`;
}

const INSTRUCTIONS: Record<Mode, string> = {
  tickets: 'Choose the Destination tickets you keep.',
  turn: 'Draw 2 Train cards, claim a lit Route, or draw Destination tickets.',
  second: 'Take your second Train card: from the Deck, or a Market card that is not Wild.',
  claim: 'Choose the cards to pay, then claim the Route.',
  over: 'Your Turn is over. Check your cards, then pass the computer on.',
  ended: 'The Game is over.',
};

function header(v: PlayerView, mode: Mode): string {
  const final = v.finalTurnsLeft !== null && v.phase === 'finalRound'
    ? `<span class="final">Final round: ${v.finalTurnsLeft} ${v.finalTurnsLeft === 1 ? 'Turn' : 'Turns'} left</span>` : '';
  const starting = v.phase === 'choosingTickets' ? '<span class="final">Starting tickets</span>' : '';
  return `<header class="bar">
    <span class="who"><span class="dot"></span>${esc(v.me.name)}</span>
    <span class="instruction" data-instruction>${INSTRUCTIONS[mode]}</span>
    ${final}${starting}
    ${helpLinks()}
    ${ui.error ? `<span class="error" role="alert" data-error>${esc(ui.error)}</span>` : ''}
  </header>`;
}

function actionPanel(v: PlayerView, mode: Mode, player: PlayerId): string {
  const host = ui.host as Host;
  if (mode === 'over' || mode === 'ended') {
    const label = mode === 'ended' ? 'Show the final scores' : `Pass to ${esc(nextName())}`;
    return `<div class="panel action over">
      <p><strong>${mode === 'ended' ? 'The Game is over.' : 'Turn over.'}</strong> ${newCardsText(v)}</p>
      <button class="primary big" data-action="pass">${label}</button>
    </div>`;
  }
  if (mode === 'tickets') {
    const starting = v.phase === 'choosingTickets';
    const rule = starting ? host.state.rules.startingTickets : host.state.rules.ticketDraw;
    const min = Math.min(rule.keepAtLeast, v.me.pendingTickets.length);
    const rows = v.me.pendingTickets.map((id) => {
      const t = ticket(id);
      return `<label class="ticket-choice" data-ticket="${id}" data-a="${t?.a}" data-b="${t?.b}">
        <input type="checkbox" data-keep="${id}" ${ui.keep.has(id) ? 'checked' : ''}>
        ${ticketText(id)}</label>`;
    }).join('');
    return `<div class="panel action">
      <h2>${starting ? 'Starting Destination tickets' : 'New Destination tickets'}</h2>
      ${rows}
      <p class="hint">Keep at least ${min}. Point at a ticket to see its Cities on the Map.</p>
      <button class="primary" data-action="keep">Keep ${ui.keep.size} ${ui.keep.size === 1 ? 'ticket' : 'tickets'}</button>
    </div>`;
  }
  if (mode === 'claim' && ui.selected) {
    const route = host.state.map.routes.find((r) => r.id === ui.selected)!;
    const options = paymentOptions(host.state, player, route);
    const points = host.state.rules.routePoints[route.length] ?? 0;
    const rows = options.map((o, i) => `<label class="pay-option">
      <input type="radio" name="pay" data-choice="${i}" ${i === ui.choice ? 'checked' : ''}>
      ${paymentText(o)}</label>`).join('');
    return `<div class="panel action">
      <h2>Claim ${esc(host.routeName(route.id))}</h2>
      <p>Length ${route.length}, ${route.color === 'grey' ? 'Grey: any one colour' : CARD_NAMES[route.color]}. Scores ${points} ${points === 1 ? 'point' : 'points'} and uses ${route.length} Train ${route.length === 1 ? 'piece' : 'pieces'}.</p>
      <div class="pay-options">${rows}</div>
      <div class="buttons">
        <button class="primary" data-action="claim">Claim this Route</button>
        <button data-action="cancel">Cancel</button>
      </div>
    </div>`;
  }
  const canTickets = host.allows(player, { type: 'drawTickets' });
  return `<div class="panel action">
    <button data-action="draw-tickets" class="${canTickets ? '' : 'not-allowed'}">Draw Destination tickets (${v.ticketPileSize} left)</button>
  </div>`;
}

function marketPanel(v: PlayerView, mode: Mode, player: PlayerId): string {
  const host = ui.host as Host;
  const live = mode === 'turn' || mode === 'second';
  const cards = v.market.map((c, i) => {
    const ok = live && host.allows(player, { type: 'drawMarket', index: i });
    return `<button class="card ${c}${ok ? '' : ' not-allowed'}" data-market="${i}" ${live ? '' : 'disabled'} title="Take this ${CARD_NAMES[c]} card">${CARD_NAMES[c]}</button>`;
  }).join('');
  const deckOk = live && host.allows(player, { type: 'drawDeck' });
  return `<div class="panel market">
    <h2>Market ${mode === 'second' ? '<span class="tag">second card</span>' : ''}</h2>
    <div class="cards">${cards}
      <button class="card deck${deckOk ? '' : ' not-allowed'}" data-action="deck" ${live ? '' : 'disabled'} title="Draw the top card of the Deck">Deck<small>${v.deckSize}</small></button>
    </div>
  </div>`;
}

function handPanel(v: PlayerView): string {
  const total = CARDS.reduce((n, c) => n + v.me.hand[c], 0);
  const chips = CARDS.filter((c) => v.me.hand[c] > 0).map((c) => {
    const gained = v.me.hand[c] - (ui.handAtStart?.[c] ?? v.me.hand[c]);
    return `<span class="card ${c}" data-hand="${c}">${CARD_NAMES[c]}<b>${v.me.hand[c]}</b>${gained > 0 ? `<i class="new">+${gained} new</i>` : ''}</span>`;
  }).join('');
  return `<div class="panel hand">
    <h2>Your Train cards (${total}) <span class="sub">${v.me.trainPieces} Train pieces left</span></h2>
    <div class="cards">${chips || '<span class="hint">No Train cards.</span>'}</div>
  </div>`;
}

function ticketPanel(tickets: { id: string; a: string; b: string; done: boolean }[]): string {
  const rows = tickets.map((t) => `<li data-ticket="${t.id}" data-a="${t.a}" data-b="${t.b}" class="${t.done ? 'done' : ''}">
    <span class="check">${t.done ? '&#10003;' : ''}</span>${ticketText(t.id)}</li>`).join('');
  return `<div class="panel tickets">
    <h2>Your Destination tickets</h2>
    <ul>${rows || '<li class="hint">None kept yet.</li>'}</ul>
  </div>`;
}

function playersPanel(v: PlayerView): string {
  const host = ui.host as Host;
  const lines = new Map(score(host.state).map((s) => [s.player, s.longestLine]));
  const rows = host.state.players.map((p) => {
    const o = p.id === v.me.id
      ? { name: v.me.name, color: v.me.color, score: v.me.routeScore, trains: v.me.trainPieces, cards: CARDS.reduce((n, c) => n + v.me.hand[c], 0), tickets: v.me.tickets.length }
      : (() => {
        const x = v.opponents.find((q) => q.id === p.id)!;
        return { name: x.name, color: x.color, score: x.routeScore, trains: x.trainPieces, cards: x.handSize, tickets: x.ticketCount };
      })();
    const turn = v.currentPlayer === p.id && v.phase !== 'choosingTickets';
    return `<tr class="${turn ? 'turn' : ''}"><td><span class="dot" style="background:${o.color}"></span>${esc(o.name)}${turn ? ' <small>(Turn)</small>' : ''}</td>
      <td>${o.score}</td><td>${o.trains}</td><td>${o.cards}</td><td>${o.tickets}</td><td>${lines.get(p.id) ?? 0}</td></tr>`;
  }).join('');
  return `<div class="panel players">
    <table><thead><tr><th>Player</th><th title="Route points so far">Points</th><th title="Train pieces left">Trains</th><th title="Train cards in hand">Cards</th><th title="Destination tickets kept">Tickets</th><th title="Longest line">Line</th></tr></thead>
    <tbody>${rows}</tbody></table>
  </div>`;
}

function logPanel(): string {
  const host = ui.host as Host;
  const colors = new Map(host.state.players.map((p) => [p.id, p.color]));
  const lines = host.log.slice(-LOG_LINES).reverse().map((l) =>
    `<li><span class="dot" style="background:${l.player ? colors.get(l.player) : 'transparent'}"></span>${esc(l.text)}</li>`).join('');
  return `<div class="panel log"><h2>What happened</h2><ul>${lines || '<li class="hint">Nothing yet.</li>'}</ul></div>`;
}

// ---- End ----

function endScreen(): string {
  const host = ui.host as Host;
  const scores = score(host.state).slice().sort((a, b) => a.rank - b.rank);
  const minutes = Math.round((Date.now() - ui.startedAt) / 60000);
  const rows = scores.map((s) => {
    const p = host.state.players.find((q) => q.id === s.player)!;
    const tickets = [
      ...s.ticketsCompleted.map((id) => `<li class="done">&#10003; ${ticketText(id)}</li>`),
      ...s.ticketsFailed.map((id) => `<li class="failed">&#10007; ${ticketText(id)}</li>`),
    ].join('');
    return `<tr data-rank="${s.rank}"><td class="rank">${s.rank}</td>
      <td><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</td>
      <td>${s.routePoints}</td>
      <td>${signed(s.ticketPoints)}<ul class="ticket-results">${tickets}</ul></td>
      <td>${s.longestLine}${s.longestLineBonus ? ` <strong>+${s.longestLineBonus}</strong>` : ''}</td>
      <td class="total">${s.total}</td></tr>`;
  }).join('');
  const owners = Object.fromEntries(host.state.players.map((p) => [p.id, { color: p.color, initial: p.name.slice(0, 1).toUpperCase(), name: p.name }]));
  const board = renderBoard({ map: host.state.map, claims: host.state.claims, owners, lit: new Set(), dimUnlit: false, selected: null, tickets: [], ticketColor: '#000' });
  const winners = scores.filter((s) => s.rank === 1).map((s) => host.name(s.player));
  return `<div class="end">
    <h1>${winners.length > 1 ? `Shared win: ${esc(winners.join(' and '))}` : `${esc(winners[0] ?? '')} wins`}</h1>
    <p data-turns="${host.turns}">${host.turns} Turns in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}. Seed ${ui.seed}.</p>
    <table class="scores"><thead><tr><th>Rank</th><th>Player</th><th>Routes</th><th>Destination tickets</th><th>Longest line</th><th>Total</th></tr></thead>
      <tbody>${rows}</tbody></table>
    <div class="end-map">${board}</div>
    <button class="primary big" data-action="again">New Game</button>
  </div>`;
}

// ---- Helpers ----

function ticket(id: TicketId) {
  return (ui.host as Host).state.map.tickets.find((t) => t.id === id);
}

function ticketText(id: TicketId): string {
  const host = ui.host as Host;
  const t = ticket(id);
  if (!t) return esc(id);
  return `<span class="ticket-name">${esc(host.cityName(t.a))} to ${esc(host.cityName(t.b))}</span> <span class="pts">${t.points}</span>`;
}

function paymentText(p: Payment): string {
  const parts: string[] = [];
  if (p.color && p.colorCount > 0) parts.push(`<span class="card small ${p.color}">${p.colorCount} ${CARD_NAMES[p.color]}</span>`);
  if (p.wild > 0) parts.push(`<span class="card small wild">${p.wild} Wild</span>`);
  return parts.join(' + ');
}

function signed(n: number): string {
  return n > 0 ? `+${n}` : `${n}`;
}

function newCardsText(v: PlayerView): string {
  const gained = CARDS.filter((c) => v.me.hand[c] > (ui.handAtStart?.[c] ?? 0))
    .map((c) => `${v.me.hand[c] - (ui.handAtStart?.[c] ?? 0)} ${CARD_NAMES[c]}`);
  return gained.length > 0 ? `New cards: ${gained.join(', ')}.` : '';
}

function nextName(): string {
  const host = ui.host as Host;
  const state = host.state;
  if (state.phase === 'choosingTickets') {
    const next = state.players.find((p) => host.view(p.id).me.pendingTickets.length > 0);
    if (next) return next.name;
  }
  return host.name(host.view(state.players[0]!.id).currentPlayer);
}

// ---- Acting ----

function act(action: Action): void {
  if (ui.screen.kind !== 'table') return;
  const player = ui.screen.player;
  const result = (ui.host as Host).act(player, action);
  if (!result.ok) {
    ui.error = RULE_ERRORS[result.error.code];
    render();
    return;
  }
  ui.error = null;
  ui.selected = null;
  ui.choice = 0;
  const drew = action.type === 'drawMarket' || action.type === 'drawDeck';
  ui.secondDraw = drew && !result.turnOver;
  if (action.type === 'drawTickets') ui.keep = new Set((ui.host as Host).view(player).me.pendingTickets);
  if (result.turnOver) {
    ui.screen = { kind: 'table', player, over: true };
  }
  render();
}

function clickRoute(routeId: RouteId): void {
  if (ui.screen.kind !== 'table' || ui.screen.over) return;
  const host = ui.host as Host;
  const player = ui.screen.player;
  const route = host.state.map.routes.find((r) => r.id === routeId);
  if (!route) return;
  if (paymentOptions(host.state, player, route).length > 0) {
    ui.selected = routeId;
    ui.choice = 0;
    ui.error = null;
  } else {
    // Ask the Rules why, with the payment that comes closest.
    const result = host.check(player, { type: 'claimRoute', routeId, cards: bestTry(host.state, player, route) });
    ui.error = result ? RULE_ERRORS[result.code] : null;
  }
  render();
}

app.addEventListener('click', (e) => {
  const el = (e.target as Element).closest<HTMLElement | SVGElement>('[data-action],[data-market],[data-route]');
  if (!el) return;
  const d = el.dataset;
  if (d.route) return clickRoute(d.route);
  if (d.market !== undefined) return act({ type: 'drawMarket', index: Number(d.market) });
  const host = ui.host;
  switch (d.action) {
    case 'new-seed': ui.seed = randomSeed(); render(); break;
    case 'start': startGame(); break;
    case 'reveal': if (ui.screen.kind === 'cover') reveal(ui.screen.player); break;
    case 'deck': act({ type: 'drawDeck' }); break;
    case 'draw-tickets': act({ type: 'drawTickets' }); break;
    case 'keep': act({ type: 'keepTickets', ticketIds: [...ui.keep] }); break;
    case 'cancel': ui.selected = null; ui.error = null; render(); break;
    case 'claim': {
      if (ui.screen.kind !== 'table' || !ui.selected || !host) break;
      const route = host.state.map.routes.find((r) => r.id === ui.selected)!;
      const option = paymentOptions(host.state, ui.screen.player, route)[ui.choice];
      if (option) act({ type: 'claimRoute', routeId: route.id, cards: option.cards });
      break;
    }
    case 'pass': passOn(); break;
    case 'again': ui.screen = { kind: 'start' }; ui.host = null; ui.seed = randomSeed(); render(); break;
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
  } else if (d.seatOn !== undefined) {
    ui.seats[Number(d.seatOn)]!.on = el.checked;
  } else if (d.seatColor !== undefined) {
    ui.seats[Number(d.seatColor)]!.color = el.value;
    render();
  } else if (d.seed !== undefined) {
    ui.seed = Number(el.value);
  }
});

app.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.dataset.seatName !== undefined) ui.seats[Number(el.dataset.seatName)]!.name = el.value;
  if (el.dataset.seed !== undefined) ui.seed = Number(el.value);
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
