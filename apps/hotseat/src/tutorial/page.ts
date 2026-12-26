// The tutorial page: a first-time Player learns the rules by playing a short
// scripted Game (issue #73). The table draws the Game state of a TutorialRun;
// a coach panel says what to do, and the step lights up where. Every word
// comes from the Message table; every rule question goes to the engine.
import { CARD_COLORS, type Action, type Card, type RouteId, type TicketId } from '@rallare/engine';
import { escapeXml as esc, US_MAP } from '@rallare/maps';
import { renderBoard } from '../board.js';
import { CARD_NAMES, POINTS_TABLE, pointsRows, TUTORIAL_UI, type TutorialFacts } from '../../../client/src/words.js';
import { installRulesCard } from '../rules-card.js';
import { TUTORIAL } from '../../../client/src/tutorial/script.js';
import { TutorialBroken, TutorialRun } from '../../../client/src/tutorial/run.js';
import type { Highlight } from '../../../client/src/tutorial/script.js';
import '../style.css';
import './tutorial.css';

const CARDS: Card[] = [...CARD_COLORS, 'wild'];
const LOG_LINES = 8;

const ui = {
  run: new TutorialRun(TUTORIAL, US_MAP),
  selected: null as RouteId | null,
  keep: new Set<TicketId>(),
  keepKey: '',
  hint: null as string | null,
  broken: false,
};

const app = document.getElementById('app') as HTMLElement;

function render(): void {
  const run = ui.run;
  const me = run.state.players.find((p) => p.id === run.learner)!;
  // A fresh choice of tickets starts with every ticket ticked, as in a real Game.
  const key = me.pendingTickets.join(',');
  if (key !== ui.keepKey) { ui.keep = new Set(me.pendingTickets); ui.keepKey = key; }
  const step = run.step;
  document.title = TUTORIAL_UI.pageTitle;
  document.body.dataset.screen = 'tutorial';
  document.body.dataset.step = step.id;
  const lit = highlightedRoutes(step.highlight);
  const done = new Set(scoreOf().ticketsCompleted);
  const tickets = [
    ...me.tickets.map((id) => ticketMark(id, false, done)),
    ...(choosing() ? me.pendingTickets.map((id) => ticketMark(id, true, done)) : []),
  ];
  const owners = Object.fromEntries(run.state.players.map((p) => [p.id, { color: p.color, initial: p.name.slice(0, 1).toUpperCase(), name: p.name }]));
  const board = renderBoard({
    map: run.state.map, claims: run.state.claims, owners, lit, dimUnlit: lit.size > 0,
    selected: ui.selected, tickets, ticketColor: me.color,
  });
  app.innerHTML = `<div class="table tutorial" style="--player:${me.color}">
    <header class="bar">
      <span class="who">${esc(TUTORIAL_UI.heading)}</span>
      <span class="instruction" data-progress>${esc(TUTORIAL_UI.step(run.index + 1, TUTORIAL.steps.length))}</span>
      ${run.state.phase === 'finalRound' ? `<span class="final">${esc(TUTORIAL_UI.finalRound)}</span>` : ''}
      <span class="bar-end">
        <button data-rules-card>${esc(TUTORIAL_UI.rulesCard)}</button>
        <a href="./" class="leave">${esc(TUTORIAL_UI.leave)}</a>
      </span>
    </header>
    <div class="layout">
      <section class="map-wrap">${board}</section>
      <aside class="side">
        ${coachPanel()}
        ${actionPanel()}
        ${marketPanel()}
        ${handPanel()}
        ${ticketPanel()}
        ${playersPanel()}
        ${logPanel()}
      </aside>
    </div>
  </div>`;
}

// ---- Panels ----

function coachPanel(): string {
  const run = ui.run;
  const t = run.text();
  const facts = run.facts();
  const bullets = t.bullets ? `<ul>${t.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : '';
  const points = t.pointsTable ? pointsTableHtml() : '';
  const scores = t.scoresTable ? scoresTableHtml(facts) : '';
  const d = run.step.do;
  let button = '';
  if (run.atEnd) {
    button = `<div class="buttons"><a class="button primary" href="./" data-action="finish">${esc(TUTORIAL_UI.finish)}</a>
      <button data-action="restart">${esc(TUTORIAL_UI.restart)}</button></div>`;
  } else if (d.kind !== 'act') {
    button = `<div class="buttons"><button class="primary" data-action="next">${esc(TUTORIAL_UI.next)}</button></div>`;
  }
  const hint = ui.broken
    ? `<p class="error" role="alert">${esc(TUTORIAL_UI.broken)}</p>`
    : ui.hint ? `<p class="coach-hint" role="alert" data-hint>${esc(ui.hint)}</p>` : '';
  return `<div class="panel coach" data-coach="${run.step.id}" aria-live="polite">
    <h2>${esc(t.title)}</h2>
    ${t.lines.map((l) => `<p>${esc(l)}</p>`).join('')}
    ${bullets}${points}${scores}${hint}${button}
  </div>`;
}

function actionPanel(): string {
  const run = ui.run;
  const me = run.state.players.find((p) => p.id === run.learner)!;
  const d = run.step.do;
  // The ticket choice shows only on the step that teaches it, with the lesson's choice marked.
  if (me.pendingTickets.length > 0 && d.kind === 'act' && d.action.type === 'keepTickets') {
    const wanted = d.action.ticketIds;
    const rows = me.pendingTickets.map((id) => {
      const keep = wanted.includes(id);
      return `<label class="ticket-choice" data-ticket="${id}" data-a="${ticket(id).a}" data-b="${ticket(id).b}" data-suggested="${keep ? 'keep' : 'return'}">
      <input type="checkbox" data-keep="${id}" ${ui.keep.has(id) ? 'checked' : ''}> ${ticketText(id)}
      <span class="suggest ${keep ? 'keep' : 'return'}">${esc(keep ? TUTORIAL_UI.suggestKeep : TUTORIAL_UI.suggestReturn)}</span></label>`;
    }).join('');
    return `<div class="panel action ${lit('tickets')}">
      <h2>${esc(TUTORIAL_UI.newTickets)}</h2>
      ${rows}
      <button class="primary" data-action="keep">${esc(TUTORIAL_UI.keep(ui.keep.size))}</button>
    </div>`;
  }
  if (ui.selected) {
    const cards = d.kind === 'act' && d.action.type === 'claimRoute' ? d.action.cards : {};
    const pay = CARDS.filter((c) => (cards[c] ?? 0) > 0).map((c) => ({ card: c, n: cards[c]! }));
    return `<div class="panel action coach-lit">
      <h2>${esc(run.host.routeName(ui.selected))}</h2>
      <p>${pay.map((p) => `<span class="card small ${p.card}">${p.n} ${esc(CARD_NAMES[p.card])}</span>`).join(' + ')}</p>
      <div class="buttons"><button class="primary" data-action="claim">${esc(TUTORIAL_UI.claim)}</button></div>
    </div>`;
  }
  if (run.state.phase === 'ended' || me.pendingTickets.length > 0) return '';
  return `<div class="panel action">
    <button data-action="draw-tickets" class="${lit('ticketPile')}">${esc(TUTORIAL_UI.drawTickets(run.state.ticketPile.length))}</button>
  </div>`;
}

function marketPanel(): string {
  const run = ui.run;
  const h = run.step.highlight ?? [];
  const whole = h.some((x) => x.kind === 'market' && x.index === undefined);
  const cards = run.state.market.map((c, i) => {
    const on = h.some((x) => x.kind === 'market' && x.index === i) ? ' coach-lit' : '';
    return `<button class="card ${c}${on}" data-market="${i}">${esc(CARD_NAMES[c])}</button>`;
  }).join('');
  return `<div class="panel market${whole ? ' coach-lit' : ''}">
    <h2>${esc(TUTORIAL_UI.market)}</h2>
    <div class="cards">${cards}
      <button class="card deck ${lit('deck')}" data-action="deck">${esc(TUTORIAL_UI.deck)}<small>${run.state.deck.length}</small></button>
    </div>
  </div>`;
}

function handPanel(): string {
  const me = ui.run.state.players.find((p) => p.id === ui.run.learner)!;
  const total = CARDS.reduce((n, c) => n + me.hand[c], 0);
  const chips = CARDS.filter((c) => me.hand[c] > 0)
    .map((c) => `<span class="card ${c}" data-hand="${c}">${esc(CARD_NAMES[c])}<b>${me.hand[c]}</b></span>`).join('');
  return `<div class="panel hand ${lit('hand')}">
    <h2>${esc(TUTORIAL_UI.hand)} (${total}) <span class="sub ${lit('pieces')}" data-pieces>${esc(TUTORIAL_UI.piecesLeft(me.trainPieces))}</span></h2>
    <div class="cards">${chips}</div>
  </div>`;
}

function ticketPanel(): string {
  const me = ui.run.state.players.find((p) => p.id === ui.run.learner)!;
  const done = new Set(scoreOf().ticketsCompleted);
  const rows = me.tickets.map((id) => `<li data-ticket="${id}" data-a="${ticket(id).a}" data-b="${ticket(id).b}" class="${done.has(id) ? 'done' : ''}">
    <span class="check">${done.has(id) ? '&#10003;' : ''}</span>${ticketText(id)}</li>`).join('');
  return `<div class="panel tickets ${me.pendingTickets.length === 0 ? lit('tickets') : ''}">
    <h2>${esc(TUTORIAL_UI.tickets)}</h2>
    <ul>${rows || `<li class="hint">${esc(TUTORIAL_UI.noTickets)}</li>`}</ul>
  </div>`;
}

function playersPanel(): string {
  const run = ui.run;
  const rows = run.state.players.map((p) => {
    const turn = run.state.players[run.state.current]?.id === p.id && run.state.phase !== 'choosingTickets' && run.state.phase !== 'ended';
    return `<tr class="${turn ? 'turn' : ''}"><td><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</td><td>${p.routeScore}</td><td>${p.trainPieces}</td></tr>`;
  }).join('');
  return `<div class="panel players ${lit('players')}">
    <table><thead><tr><th>${esc(TUTORIAL_UI.players)}</th><th>${esc(TUTORIAL_UI.points)}</th><th>${esc(TUTORIAL_UI.trains)}</th></tr></thead><tbody>${rows}</tbody></table>
  </div>`;
}

function logPanel(): string {
  const run = ui.run;
  const colors = new Map(run.state.players.map((p) => [p.id, p.color]));
  const lines = run.log.slice(-LOG_LINES).reverse().map((l) =>
    `<li><span class="dot" style="background:${l.player ? colors.get(l.player) : 'transparent'}"></span>${esc(l.text)}</li>`).join('');
  return `<div class="panel log ${lit('log')}"><h2>${esc(TUTORIAL_UI.log)}</h2><ul>${lines || `<li class="hint">${esc(TUTORIAL_UI.nothingYet)}</li>`}</ul></div>`;
}

function pointsTableHtml(): string {
  const rows = pointsRows(ui.run.state.rules);
  return `<table class="points-table"><tr><th>${esc(POINTS_TABLE.length)}</th>${rows.map((r) => `<td>${r.length}</td>`).join('')}</tr>
    <tr><th>${esc(POINTS_TABLE.points)}</th>${rows.map((r) => `<td>${r.points}</td>`).join('')}</tr></table>`;
}

function scoresTableHtml(facts: TutorialFacts): string {
  const h = TUTORIAL_UI.scoresHead;
  const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
  const rows = (facts.scores ?? []).map((s) => `<tr data-rank="${s.rank}"><td>${esc(s.name)}</td><td>${s.routes}</td><td>${signed(s.tickets)}</td>
    <td>${s.line}${s.bonus ? ` <strong>+${s.bonus}</strong>` : ''}</td><td class="total">${s.total}</td></tr>`).join('');
  return `<table class="scores coach-scores"><thead><tr><th>${esc(h.player)}</th><th>${esc(h.routes)}</th><th>${esc(h.tickets)}</th><th>${esc(h.line)}</th><th>${esc(h.total)}</th></tr></thead><tbody>${rows}</tbody></table>`;
}

// ---- Helpers ----

/** The class that lights up a part of the table, if the step names it. */
function lit(kind: Highlight['kind']): string {
  return (ui.run.step.highlight ?? []).some((h) => h.kind === kind && !('index' in h && h.index !== undefined)) ? 'coach-lit' : '';
}

function highlightedRoutes(highlight: Highlight[] | undefined): Set<RouteId> {
  return new Set((highlight ?? []).flatMap((h) => (h.kind === 'route' ? [h.route] : [])));
}

/** True on the step where the learner chooses Destination tickets. */
function choosing(): boolean {
  const d = ui.run.step.do;
  return d.kind === 'act' && d.action.type === 'keepTickets';
}

function scoreOf() {
  // `score` on a Game that has not ended scores it as it stands: the check marks on finished tickets.
  return ui.run.scores().find((s) => s.player === ui.run.learner)!;
}

function ticket(id: TicketId) {
  return ui.run.state.map.tickets.find((t) => t.id === id)!;
}

function ticketMark(id: TicketId, pending: boolean, done: Set<TicketId>) {
  const t = ticket(id);
  return { id, a: t.a, b: t.b, done: done.has(id), pending };
}

function ticketText(id: TicketId): string {
  const t = ticket(id);
  return `<span class="ticket-name">${esc(ui.run.host.cityName(t.a))} to ${esc(ui.run.host.cityName(t.b))}</span> <span class="pts">${t.points}</span>`;
}

// ---- Acting ----

function guard(work: () => void): void {
  try {
    work();
  } catch (e) {
    if (!(e instanceof TutorialBroken)) throw e;
    // The script and the Rules disagree: say so on screen and in the console, where the tests look.
    console.error(e.message);
    ui.broken = true;
  }
  render();
}

function act(action: Action): void {
  guard(() => {
    const result = ui.run.act(action);
    ui.hint = result.ok ? null : TUTORIAL_UI.followStep;
    if (result.ok) ui.selected = null;
  });
}

function clickRoute(routeId: RouteId): void {
  const d = ui.run.step.do;
  if (d.kind === 'act' && d.action.type === 'claimRoute' && d.action.routeId === routeId) {
    ui.selected = routeId;
    ui.hint = null;
  } else {
    ui.hint = TUTORIAL_UI.followStep;
  }
  render();
}

app.addEventListener('click', (e) => {
  const el = (e.target as Element).closest<HTMLElement | SVGElement>('[data-action],[data-market],[data-route]');
  if (!el) return;
  const d = el.dataset;
  if (d.route) return clickRoute(d.route);
  if (d.market !== undefined) return act({ type: 'drawMarket', index: Number(d.market) });
  switch (d.action) {
    case 'next': guard(() => { ui.hint = null; ui.run.next(); }); break;
    case 'deck': act({ type: 'drawDeck' }); break;
    case 'draw-tickets': act({ type: 'drawTickets' }); break;
    case 'keep': act({ type: 'keepTickets', ticketIds: [...ui.keep] }); break;
    case 'claim': {
      const step = ui.run.step.do;
      if (step.kind === 'act' && step.action.type === 'claimRoute' && ui.selected) act(step.action);
      break;
    }
    case 'restart':
      ui.run = new TutorialRun(TUTORIAL, US_MAP);
      ui.selected = null;
      ui.hint = null;
      ui.broken = false;
      render();
      break;
  }
});

app.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.dataset.keep === undefined) return;
  if (el.checked) ui.keep.add(el.dataset.keep); else ui.keep.delete(el.dataset.keep);
  render();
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
