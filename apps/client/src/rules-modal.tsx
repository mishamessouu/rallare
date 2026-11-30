// The in-game and in-Lobby Rules card modal. Reads all rule numbers directly
// from `@rallare/engine` (via `rulesNumbers` and `pointsRows`) so the words
// never drift from the actual Rules engine.
import { useEffect } from 'react';
import { DEFAULT_RULES } from '@rallare/engine';
import { POINTS_TABLE, pointsRows, rulesCard } from '../../hotseat/src/messages.js';
import { rulesNumbers } from '../../hotseat/src/rules-card.js';
import { t } from './messages.js';

export function RulesModal({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const card = rulesCard(rulesNumbers(DEFAULT_RULES));
  const rows = pointsRows(DEFAULT_RULES);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={t.rulesModalTitle} onClick={onClose}>
      <div className="panel rules-modal" onClick={(e) => e.stopPropagation()}>
        <div className="rules-head">
          <h2>{t.rulesModalTitle}</h2>
          <button type="button" className="ghost small" onClick={onClose}>{t.rulesClose}</button>
        </div>
        <div className="rules-sections">
          {card.sections.map((section) => (
            <section key={section.head}>
              <h3>{section.head}</h3>
              <ul>
                {section.items.map((item) => <li key={item}>{item}</li>)}
              </ul>
              {section.pointsTable ? (
                <table className="points-table">
                  <tbody>
                    <tr>
                      <th>{POINTS_TABLE.length}</th>
                      {rows.map((r) => <td key={r.length}>{r.length}</td>)}
                    </tr>
                    <tr>
                      <th>{POINTS_TABLE.points}</th>
                      {rows.map((r) => <td key={r.length}><strong>+{r.points}</strong></td>)}
                    </tr>
                  </tbody>
                </table>
              ) : null}
            </section>
          ))}
        </div>
        <div className="rules-foot">
          <a className="tutorial-cta" href="tutorial" target="_blank" rel="noopener noreferrer">{t.tutorialLink}</a>
          <button type="button" className="primary" onClick={onClose}>{t.rulesClose}</button>
        </div>
      </div>
    </div>
  );
}
