// What a person sees when a part of the page does not work: never an empty page.
import { Component, type ReactNode } from 'react';
import { t } from './messages.js';

/** For parts the page works without, such as the Board behind the words. */
export class Optional extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override render() { return this.state.failed ? null : this.props.children; }
}

const RELOADED = 'rallare:reloaded-at';

/** Around everything else. A new version of the game is the usual reason that a file is missing, so it loads the page again by itself, but at most once a minute. */
export class Rescue extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }

  override componentDidCatch() {
    document.getElementById('boot')?.remove();
    try {
      if (Date.now() - Number(sessionStorage.getItem(RELOADED)) < 60_000) return;
      sessionStorage.setItem(RELOADED, String(Date.now()));
      location.reload();
    } catch { /* no storage: do not risk a loop */ }
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="notice rescue" role="alert">
        <h1>{t.brokenTitle}</h1>
        <p>{t.brokenText}</p>
        <button type="button" className="clay-button" onClick={() => location.reload()}>{t.loadAgain}</button>
      </main>
    );
  }
}
