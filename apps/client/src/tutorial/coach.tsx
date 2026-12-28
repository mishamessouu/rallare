// The coach on top of the table: the foreman's card with a few words for each
// step, and a pointer at the thing to click. Both follow the table by measuring
// it a few times a second and moving with CSS, so React does no work for it.
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { VIEWS } from '../board/views.js';
import { sound } from '../sound.js';
import { TUTORIAL_UI } from '../words.js';
import { Foreman, type Mood } from './foreman.js';
import type { TutorialStep } from './script.js';
import { targetOf, type Target } from './targets.js';
import type { TutorialRoom } from './tutorial-room.js';

const MEASURE_MS = 100;
/** Space between the card and what is around it. */
const GAP = 12;
const PHONE = 900;

export function Coach({ room, onAgain, exit, hasRoom }: { room: TutorialRoom; onAgain: () => void; exit: string; hasRoom: boolean }) {
  const coach = useSyncExternalStore(room.subscribe, () => room.coach);
  const card = useRef<HTMLElement>(null);
  const pointer = useRef<HTMLDivElement>(null);
  const { step, text, watching, hint, tries, atEnd, broken } = coach;

  useLayoutEffect(() => {
    let turned = 0;
    const follow = () => {
      // Nothing to click while the table celebrates over it.
      const busy = watching || broken || document.querySelector('.m-final') !== null;
      const target = busy ? null : targetOf(step, room.run.learner);
      // Give the camera time to get there before asking again.
      if (performance.now() - turned > 1500 && showRoute(target)) turned = performance.now();
      point(pointer.current, target);
      place(card.current, target, step);
    };
    follow();
    const timer = setInterval(follow, MEASURE_MS);
    window.addEventListener('resize', follow);
    return () => { clearInterval(timer); window.removeEventListener('resize', follow); };
  }, [step, watching, broken, room]);

  useEffect(() => { if (hint) sound.play('error'); }, [hint, tries]);

  // On a phone the tickets are a row that scrolls sideways: bring the one this step talks about into sight, or else the pile at its start.
  useEffect(() => {
    const at = step.highlight === 'tickets' ? `[data-ticket="${step.ticket}"]` : '[data-action="draw-tickets"]';
    document.querySelector(at)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [step]);

  const isNext = step.do.kind !== 'act' && !atEnd;
  const mood: Mood = broken || hint ? 'oops' : watching || atEnd || step.id === 'ticketDone' ? 'cheer' : 'smile';
  const words = broken ? [TUTORIAL_UI.broken] : hint ? [hint] : watching && text.after ? [text.after] : text.lines;
  const done = (coach.index + (atEnd ? 1 : 0)) / coach.count;

  return (
    <>
      {step.id === 'welcome' ? <div className="tut-scrim" /> : null}
      <div className={`tut-pointer${isNext ? ' look' : ''}`} ref={pointer} hidden aria-hidden="true">
        <i className="tut-ring" />
        <svg className="tut-arrow" viewBox="0 0 40 48"><path d="M13 4h14v20h10L20 44 3 24h10z" /></svg>
      </div>
      <section
        className={`tut-card${step.id === 'welcome' ? ' hello' : ''}${atEnd ? ' bye' : ''}${watching ? ' watching' : ''}`}
        ref={card}
        aria-label={TUTORIAL_UI.coach}
        data-coach={step.id}
        data-watching={watching}
      >
        <Foreman key={step.id} mood={mood} />
        <div className="tut-body">
          <div className="tut-words" key={`${step.id}:${watching}:${tries}`} data-hint={hint ? tries : undefined} aria-live="polite">
            {watching || hint || broken ? null : <h2>{text.title}</h2>}
            {words.map((line) => <p key={line}>{line}</p>)}
          </div>
          {broken || atEnd ? (
            <div className="tut-buttons">
              <a className="tut-button" href={exit} data-coach-action="create">{hasRoom ? TUTORIAL_UI.backToRoom : TUTORIAL_UI.createRoom}</a>
              <button type="button" className="tut-button quiet" data-coach-action="again" onClick={onAgain}>{TUTORIAL_UI.again}</button>
            </div>
          ) : isNext && !watching ? (
            <div className="tut-buttons">
              <button type="button" className="tut-button" data-coach-action="next" onClick={() => { sound.play('click'); room.next(); }}>{text.next}</button>
            </div>
          ) : null}
        </div>
        <div className="tut-rail" role="progressbar" aria-valuemin={0} aria-valuemax={coach.count} aria-valuenow={coach.index + 1} aria-label={TUTORIAL_UI.step(coach.index + 1, coach.count)}>
          <span style={{ transform: `scaleX(${done})` }} />
          <i style={{ transform: `translateX(${done * 100}%)` }}><svg viewBox="0 0 34 24" aria-hidden="true">
            <path d="M3 3h12v4h9V3h5v5q3 1 3 5v5H3z" fill="#c9482f" /><rect x="6" y="6" width="6" height="5" rx="1" fill="#ffe9b8" />
            <circle cx="9" cy="19" r="4" fill="#3b2a20" /><circle cx="18" cy="19" r="4" fill="#3b2a20" /><circle cx="27" cy="19" r="4" fill="#3b2a20" />
          </svg></i>
        </div>
        {atEnd || broken ? null : <a className="tut-leave" href={exit} data-coach-action="leave">{TUTORIAL_UI.leave}</a>}
      </section>
    </>
  );
}

function point(el: HTMLDivElement | null, target: Target | null): void {
  if (!el) return;
  if (!target) { el.hidden = true; return; }
  if (el.dataset.key !== target.key) {
    // A new thing to look at: laid out again from hidden, the ring and the arrow start to move again.
    el.hidden = true;
    void el.offsetWidth;
  }
  el.hidden = false;
  // Glide with a target that moves, jump to a new one.
  el.classList.toggle('glide', el.dataset.key === target.key);
  el.dataset.key = target.key;
  const pad = target.round ? 0 : 6;
  el.classList.toggle('round', target.round);
  // Around a wide panel or a ticket the ring is clear enough, and an arrow would cover the words above it.
  el.classList.toggle('plain', target.width > 300 || target.key.startsWith('[data-ticket'));
  // The card sits right above the Market on a phone, so the arrow comes from below there.
  el.classList.toggle('below', target.y < 90 || (!target.round && window.innerWidth <= PHONE));
  el.style.transform = `translate(${target.x - pad}px, ${target.y - pad}px)`;
  el.style.width = `${target.width + 2 * pad}px`;
  el.style.height = `${target.height + 2 * pad}px`;
}

/** Puts the card on the left, right above whatever the table shows at the bottom there, and never over the target. */
function place(el: HTMLElement | null, target: Target | null, step: TutorialStep): void {
  if (!el) return;
  const rect = (panel: string) => document.querySelector(`[data-panel="${panel}"]`)?.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = el;
  // The Final round and the ending have the stage for themselves; the foreman comes back after them.
  el.classList.toggle('away', document.querySelector('.ceremony, .m-final') !== null);
  let top: number;
  let aside = false;
  if (step.id === 'welcome') {
    top = (window.innerHeight - height) / 2;
  } else {
    const panels = ['tray', 'tickets', 'market', 'choose', 'claim'].map(rect).filter((r) => r !== undefined);
    // The tickets on a phone stand at the top: they are not below the card.
    const below = panels.filter((r) => r.height > 0 && r.left < width + GAP && r.top > window.innerHeight * 0.25).map((r) => r.top);
    top = Math.max(4, Math.min(window.innerHeight, ...below) - height - GAP);
    const inTheWay = target && target.x < width + 2 * GAP && target.y + target.height > top - GAP && target.y < top + height;
    if (inTheWay) {
      top = target.y - height - 60;
      // No room above it on a phone held sideways: then the card stands on the other side.
      aside = top < GAP && target.x + target.width < window.innerWidth - width - 2 * GAP;
      top = Math.max(GAP, top);
    }
  }
  el.classList.toggle('aside', aside);
  el.style.setProperty('--top', `${Math.round(top)}px`);
}

/** On a small screen the Route can be outside the picture: then ask the table for the view that shows it, as the number keys do. */
function showRoute(target: Target | null): boolean {
  if (!target?.round) return false;
  const x = target.x + target.width / 2;
  if (x > 24 && x < window.innerWidth - 24) return false;
  const { key } = VIEWS[x <= 24 ? 'west' : 'east'];
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  return true;
}
