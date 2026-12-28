// The front page: the Board is the picture, and one name and one button put a
// person in a Room of their own.
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { Wordmark } from './brand.js';
import { t } from './messages.js';
import { cleanCode, loadName, loadToken, NAME_MAX, saveName } from './room-link.js';
import { createRoom } from './room.js';
import { Optional } from './safety.js';
import { sound } from './sound.js';

const RulesModal = lazy(() => import('./rules-modal.js').then((m) => ({ default: m.RulesModal })));

const LAST_ROOM = 'rallare:last-room';

/** The Room this person sits in, so the front page can show the way back. */
export function rememberRoom(code: string): void {
  try { localStorage.setItem(LAST_ROOM, code); } catch { /* no storage */ }
}

/** Null when this browser has no Seat there any more. */
function lastRoom(): string | null {
  try {
    const code = localStorage.getItem(LAST_ROOM);
    return code && loadToken(code) ? code : null;
  } catch {
    return null;
  }
}

export function Home({ onEnter, onIdle }: { onEnter: (code: string) => void; onIdle: () => void }) {
  const [name, setName] = useState(loadName);
  const [back] = useState(lastRoom);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState(false);
  const [rules, setRules] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.body.dataset.screen = 'home';
    document.title = t.pageTitle;
    // Fetch the table while the person types, so the Room opens at once. Not before the Board stands, also on a slow computer.
    const timer = setTimeout(onIdle, 3000);
    // A phone would open its keyboard over the page.
    if (window.matchMedia('(pointer: fine)').matches) nameInput.current?.focus();
    return () => clearTimeout(timer);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const clean = name.trim();
    if (!clean) { setError(t.needName); nameInput.current?.focus(); return; }
    sound.play('click');
    setBusy(true);
    setError(null);
    saveName(clean);
    const result = await createRoom(clean);
    if ('code' in result) { onEnter(result.code); return; }
    setBusy(false);
    setError(t.createErrors[result.error]);
    sound.play('error');
  };

  const enter = (e: FormEvent) => {
    e.preventDefault();
    const clean = cleanCode(code);
    if (!clean) { setCodeError(true); return; }
    if (name.trim()) saveName(name.trim());
    onEnter(clean);
  };

  return (
    <main className="home">
      <div className="home-words">
        <h1><Wordmark /></h1>
        <p className="home-tagline">{t.tagline}</p>
        {back ? <button type="button" className="clay-button green home-back" data-action="back-to-room" onClick={() => onEnter(back)}>{t.backToRoom(back)}</button> : null}
        <div className="home-card">
          <form className="home-create" data-form="create" onSubmit={(e) => void create(e)}>
            <label htmlFor="home-name">{t.yourName}</label>
            <input
              id="home-name"
              ref={nameInput}
              data-name
              className={error ? 'wrong' : ''}
              value={name}
              maxLength={NAME_MAX}
              placeholder={t.namePlaceholder}
              autoComplete="nickname"
              spellCheck={false}
              onChange={(e) => { setName(e.target.value); setError(null); }}
            />
            <button type="submit" className="clay-button" disabled={busy}>{busy ? t.creatingRoom : t.createRoom}</button>
            {error ? <p className="home-error" role="alert" data-error>{error}</p> : null}
          </form>
          <form className="home-code" data-form="code" onSubmit={enter}>
            <label htmlFor="home-code">{t.haveCode}</label>
            <input
              id="home-code"
              data-code
              className={codeError ? 'wrong' : ''}
              value={code}
              placeholder={t.codePlaceholder}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => { setCode(cleanCode(e.target.value) ?? e.target.value.toUpperCase()); setCodeError(false); }}
            />
            <button type="submit" className="clay-button quiet">{t.enterRoom}</button>
            {codeError ? <p className="home-error" role="alert">{t.badCode}</p> : null}
          </form>
        </div>
        <nav className="home-links">
          <a href="/tutorial" data-learn>{t.learnLink}</a>
          <button type="button" data-action="rules" onClick={() => setRules(true)}>{t.rulesButton}</button>
        </nav>
        <ul className="home-facts">{t.frontFacts.map((fact) => <li key={fact}>{fact}</li>)}</ul>
      </div>
      {rules ? <Optional><Suspense fallback={null}><RulesModal onClose={() => setRules(false)} /></Suspense></Optional> : null}
    </main>
  );
}
