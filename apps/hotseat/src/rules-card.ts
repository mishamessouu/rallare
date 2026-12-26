// The Rules card: every rule on one screen, over any page. Its words come from
// the Message table and its numbers from the rules config (issue #41).
import { CARD_COLORS, DEFAULT_RULES, FIXED_RULES, type RulesConfig } from '@rallare/engine';
import { escapeXml as esc } from '@rallare/maps';
import { HELP, POINTS_TABLE, pointsRows, rulesCard, type RulesNumbers } from './messages.js';

/** The rules numbers that the tutorial and Rules card words read, from the engine at run time. */
export function rulesNumbers(rules: RulesConfig = DEFAULT_RULES): RulesNumbers {
  return { rules, fixed: FIXED_RULES, colours: CARD_COLORS.length };
}

const ID = 'rules-card';

export function rulesCardHtml(rules: RulesConfig = DEFAULT_RULES): string {
  const card = rulesCard(rulesNumbers(rules));
  const rows = pointsRows(rules);
  const table = `<table class="points-table"><tr><th>${esc(POINTS_TABLE.length)}</th>${rows.map((r) => `<td>${r.length}</td>`).join('')}</tr>
    <tr><th>${esc(POINTS_TABLE.points)}</th>${rows.map((r) => `<td>${r.points}</td>`).join('')}</tr></table>`;
  const sections = card.sections.map((s) => `<section><h3>${esc(s.head)}</h3><ul>${s.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${s.pointsTable ? table : ''}</section>`).join('');
  return `<div class="rules-card" role="dialog" aria-modal="true" aria-labelledby="${ID}-title">
    <div class="rules-card-head"><h2 id="${ID}-title">${esc(card.title)}</h2><button data-rules-close>${esc(HELP.close)}</button></div>
    <div class="rules-card-body">${sections}</div>
  </div>`;
}

/** Open the Rules card from any element with `data-rules-card`. Close it with its button, a click outside, or Escape. */
export function installRulesCard(rules: RulesConfig = DEFAULT_RULES): void {
  const close = () => document.getElementById(ID)?.remove();
  document.addEventListener('click', (e) => {
    const target = e.target as Element;
    if (target.closest('[data-rules-card]')) {
      if (document.getElementById(ID)) return;
      const overlay = document.createElement('div');
      overlay.id = ID;
      overlay.className = 'rules-card-overlay';
      overlay.innerHTML = rulesCardHtml(rules);
      document.body.append(overlay);
      overlay.querySelector<HTMLButtonElement>('[data-rules-close]')?.focus();
      return;
    }
    if (target.closest('[data-rules-close]') || target.id === ID) close();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
}

/** The two help links for a game page header: the tutorial in a new tab, and the Rules card. */
export function helpLinks(): string {
  return `<span class="help-links"><a href="tutorial.html" target="_blank" rel="noopener" data-how-to-play>${esc(HELP.howToPlay)}</a>
    <button data-rules-card>${esc(HELP.rulesCard)}</button></span>`;
}
