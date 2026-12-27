// The end of a Game. First the ending ceremony: the Board stays in sight while
// a train for each Player races to the Final score, ticket by ticket. Then the
// final table: who won and why, and Play again.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PlayerId, RouteId, TicketId } from '@rallare/engine';
import { US_MAP } from '@rallare/maps';
import { longestPath, scriptOf, type EndingStep } from './end-screen-script.js';
import { t } from './messages.js';
import { calm, Confetti } from './moments-confetti.js';
import { Stamp } from './moments.js';
import { sound } from './sound.js';
import type { SeatState } from './table-state.js';
import { ticketPath } from './ticket-path.js';
import './end-screen.css';

const seatOf = (s: SeatState, id: PlayerId) => s.seats.find((p) => p.id === id);
const nameOf = (s: SeatState, id: PlayerId) => seatOf(s, id)?.name ?? id;
const colorOf = (s: SeatState, id: PlayerId) => seatOf(s, id)?.color ?? '#b34b35';
const cityName = (id: string) => US_MAP.cities.find((c) => c.id === id)?.name ?? id;
const ticketOf = (id: TicketId) => US_MAP.tickets.find((x) => x.id === id);
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/** The Game whose ceremony this page has shown, so a look at the Board does not start it again. */
let shown = '';

export function EndScreen({
  s,
  lobbyReady,
  online,
  onHide,
  onPlayAgain,
  onHighlight,
}: {
  s: SeatState;
  /** Somebody else already went back to the Lobby to play again. */
  lobbyReady: boolean;
  online: boolean;
  onHide: () => void;
  onPlayAgain: () => void;
  /** Lights these Routes on the Board, or none. */
  onHighlight?: (routes: RouteId[] | null) => void;
}) {
  const game = JSON.stringify([s.turns, s.final]);
  const [done, setDone] = useState(shown === game);
  const [party, setParty] = useState(false);
  const finish = () => { shown = game; setDone(true); setParty(true); };
  return (
    <>
      {done
        ? <FinalTable s={s} lobbyReady={lobbyReady} online={online} onHide={onHide} onAgain={onPlayAgain} />
        : <Ceremony s={s} onWinner={() => setParty(true)} onDone={finish} onHighlight={onHighlight} />}
      {party ? <WinnerConfetti s={s} /> : null}
    </>
  );
}

/** Outlives the change from the ceremony to the final table. */
function WinnerConfetti({ s }: { s: SeatState }) {
  const colors = (s.final ?? []).filter((x) => x.rank === 1).map((x) => colorOf(s, x.player));
  return (
    <div className="party">
      <Confetti colors={[...colors, ...colors, '#fff6df', '#ffd838', '#e8862e']} count={320} from={[{ x: 0, y: 0.8 }, { x: 1, y: 0.8 }]} power={1.5} />
    </div>
  );
}

function Ceremony({ s, onWinner, onDone, onHighlight }: { s: SeatState; onWinner: () => void; onDone: () => void; onHighlight: ((routes: RouteId[] | null) => void) | undefined }) {
  const [steps] = useState(() => scriptOf(s.final ?? [], US_MAP));
  const [at, setAt] = useState(0);
  const step = steps[at]!;
  const calls = useRef({ onWinner, onDone, onHighlight });
  calls.current = { onWinner, onDone, onHighlight };

  // The rest of the table steps back while the scores are told.
  useEffect(() => {
    document.body.dataset.ceremony = '';
    return () => {
      delete document.body.dataset.ceremony;
      calls.current.onHighlight?.(null);
    };
  }, []);

  useEffect(() => {
    const own = (id: PlayerId) => US_MAP.routes.filter((r) => s.view.claims[r.id] === id);
    let light: RouteId[] | null = null;
    if (step.kind === 'routes') sound.play('whistle');
    if (step.kind === 'ticket') {
      sound.play(step.done ? 'reveal' : 'fail', step.ms * STAMP_AT);
      const ticket = ticketOf(step.ticket);
      const path = step.done && ticket ? ticketPath(US_MAP, s.view.claims, step.player, ticket.a, ticket.b) : null;
      if (path?.kind === 'connected') light = path.routes;
    }
    if (step.kind === 'line') {
      sound.play('points', 500);
      light = step.players.flatMap((id) => longestPath(own(id)));
    }
    if (step.kind === 'winner') { sound.play('win'); calls.current.onWinner(); }
    calls.current.onHighlight?.(light);
    const timer = setTimeout(() => (at + 1 < steps.length ? setAt(at + 1) : calls.current.onDone()), step.ms);
    return () => clearTimeout(timer);
  }, [at]); // eslint-disable-line react-hooks/exhaustive-deps

  const top = useMemo(() => {
    let best = 1;
    for (const x of steps) best = Math.max(best, ...Object.values(x.scores));
    return best;
  }, [steps]);
  const active = step.kind === 'ticket' ? [step.player] : step.kind === 'line' || step.kind === 'winner' ? step.players : null;

  return (
    <div className="end ceremony" role="dialog" aria-label={t.tabEnded} data-step={step.kind}>
      <div className="act" aria-live="polite"><Act key={at} s={s} step={step} /></div>
      <div className="race">
        {s.seats.map((p) => {
          const score = step.scores[p.id] ?? 0;
          return (
            <div
              key={p.id}
              className={`lane${active ? (active.includes(p.id) ? ' active' : ' waiting') : ''}`}
              style={{ ['--c' as string]: p.color, ['--at' as string]: Math.max(0, score) / top, ['--ms' as string]: `${step.kind === 'routes' ? step.ms - 500 : 750}ms`, ['--wait' as string]: `${waitOf(step)}ms` }}
            >
              <span className="lane-name">{p.name}</span>
              <span className="lane-rails"><span className="lane-train"><i className="wagons" /><Engine /></span></span>
              <Count value={score} ms={step.kind === 'routes' ? step.ms - 500 : 600} wait={waitOf(step)} />
            </div>
          );
        })}
      </div>
      <button type="button" className="skip-ending" data-action="skip-ending" onClick={onDone}>{t.endingSkip}</button>
    </div>
  );
}

/** The stamp falls after this part of a ticket's time; the train moves with it. */
const STAMP_AT = 0.38;
const waitOf = (step: EndingStep) => (step.kind === 'ticket' ? step.ms * STAMP_AT : step.kind === 'line' ? 700 : 0);

/** What the ceremony tells now, over the Board. */
function Act({ s, step }: { s: SeatState; step: EndingStep }) {
  switch (step.kind) {
    case 'intro': return <h2 className="act-title">{t.endingIntro}</h2>;
    case 'routes': return <h2 className="act-title">{t.endingRoutes}</h2>;
    case 'ticket': {
      const tk = ticketOf(step.ticket);
      return (
        <div className={`act-ticket ${step.done ? 'ok' : 'no'}`} style={{ ['--c' as string]: colorOf(s, step.player), ['--stamp' as string]: `${step.ms * STAMP_AT}ms` }}>
          <small>{t.endingTickets(nameOf(s, step.player))}</small>
          <h2><span>{cityName(tk?.a ?? '')}</span><i /><span>{cityName(tk?.b ?? '')}</span></h2>
          <Stamp ok={step.done} />
          <b>{step.done ? t.endingTicketDone(step.points) : t.endingTicketFailed(step.points)}</b>
        </div>
      );
    }
    case 'line':
      return (
        <div className="act-line" style={{ ['--c' as string]: colorOf(s, step.players[0]!) }}>
          <h2>{t.endingLine(step.players.map((id) => nameOf(s, id)), step.length)}</h2>
          <b>{t.endingBonus(step.bonus)}</b>
        </div>
      );
    case 'winner': return <Winner s={s} players={step.players} total={step.scores[step.players[0]!] ?? 0} />;
  }
}

function headline(s: SeatState, winners: PlayerId[]): string {
  if (winners.length > 1) return t.sharedWin(winners.map((id) => nameOf(s, id)));
  return winners[0] === s.you ? t.endingWinnerYou : t.endingWinner(nameOf(s, winners[0] ?? ''));
}

function Winner({ s, players, total }: { s: SeatState; players: PlayerId[]; total: number }) {
  return (
    <div className="act-winner" style={{ ['--c' as string]: colorOf(s, players[0] ?? '') }}>
      <span className="act-bounce"><Engine /></span>
      <h1>{headline(s, players)}</h1>
      <p>{t.endingWinnerScore(total)}</p>
    </div>
  );
}

/** A number that rolls to its new value, written straight to the page. */
function Count({ value, ms, wait }: { value: number; ms: number; wait: number }) {
  const ref = useRef<HTMLElement | null>(null);
  const now = useRef(value);
  useEffect(() => {
    const el = ref.current!;
    const from = now.current;
    const show = (n: number) => { now.current = n; const text = signless(n); if (el.textContent !== text) el.textContent = text; };
    if (calm() || from === value) { show(value); return; }
    const begin = performance.now() + wait;
    let frame = requestAnimationFrame(function roll(time) {
      const part = Math.min(1, Math.max(0, (time - begin) / ms));
      show(Math.round(from + (value - from) * (1 - (1 - part) ** 2)));
      if (part < 1) frame = requestAnimationFrame(roll);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return <strong className="lane-score" ref={ref} />;
}
const signless = (n: number) => (n < 0 ? `−${-n}` : String(n));

/** A small clay steam engine in the Player's colour, seen from the side. */
function Engine() {
  return (
    <svg className="engine" viewBox="0 0 60 40" aria-hidden="true">
      <path d="M3 8h20v22H3z" fill="var(--c)" /><path d="M0 4.5Q0 2 2.5 2h21Q26 2 26 4.5V8H0z" fill="#3a2417" /><rect x="7" y="12" width="11" height="9" rx="2" fill="#ffe9b0" />
      <rect x="20" y="14" width="32" height="16" rx="7" fill="var(--c)" /><path d="M23 17h26" stroke="#fff" strokeOpacity=".45" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M42 15l-2-9h9l-2 9z" fill="#3a2417" /><path d="M29 14.5a4.5 4.5 0 0 1 9 0z" fill="#ffd838" />
      <path d="M50 30h10l-6-9h-4z" fill="#3a2417" /><path d="M2 28h50v4H2z" fill="#3a2417" />
      <circle cx="12" cy="32" r="7" fill="#fff6df" stroke="#3a2417" strokeWidth="3" /><circle cx="30" cy="33.5" r="5.5" fill="#fff6df" stroke="#3a2417" strokeWidth="3" /><circle cx="44" cy="33.5" r="5.5" fill="#fff6df" stroke="#3a2417" strokeWidth="3" />
    </svg>
  );
}

function FinalTable({ s, lobbyReady, online, onHide, onAgain }: { s: SeatState; lobbyReady: boolean; online: boolean; onHide: () => void; onAgain: () => void }) {
  const scores = (s.final ?? []).slice().sort((a, b) => a.rank - b.rank);
  const winners = scores.filter((x) => x.rank === 1).map((x) => x.player);
  const facts = useMemo(() => factsOf(s), [s]);
  return (
    <div className="end final" role="dialog" aria-label={t.tabEnded}>
      <div className="end-sheet" style={{ ['--c' as string]: colorOf(s, winners[0] ?? '') }}>
        <header><Engine /><h1>{headline(s, winners)}</h1></header>
        <table className="end-scores">
          <thead>
            <tr><th>{t.colRank}</th><th>{t.colPlayer}</th><th>{t.colRoutes}</th><th>{t.colTicketPoints}</th><th>{t.colLongest}</th><th>{t.colTotal}</th></tr>
          </thead>
          <tbody>
            {scores.map((x, i) => (
              <tr key={x.player} data-rank={x.rank} className={x.rank === 1 ? 'first' : ''} style={{ ['--c' as string]: colorOf(s, x.player), ['--i' as string]: i }}>
                <td className="rank"><b>{x.rank}</b></td>
                <td className="player">{nameOf(s, x.player)}</td>
                <td className="num" data-label={t.colRoutes}>{x.routePoints}</td>
                <td className="tickets-cell" data-label={t.colTicketPoints}>
                  <div><b>{signed(x.ticketPoints)}</b>
                  <ul>
                    {x.ticketsCompleted.map((id) => <TicketResult key={id} id={id} done />)}
                    {x.ticketsFailed.map((id) => <TicketResult key={id} id={id} done={false} />)}
                    {x.ticketsCompleted.length + x.ticketsFailed.length === 0 ? <li>{t.endingNoTickets}</li> : null}
                  </ul></div>
                </td>
                <td className="num" data-label={t.colLongest}>{x.longestLine}{x.longestLineBonus ? <em>{t.endingBonus(x.longestLineBonus)}</em> : null}</td>
                <td className="total" data-label={t.colTotal}>{signless(x.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="end-facts">{facts.map(([label, text]) => <div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}</dl>
        <div className="end-buttons">
          {lobbyReady ? <p className="end-friend" role="status">{t.friendWantsAgain}</p> : null}
          <button type="button" className="ghost" onClick={onHide}>{t.showBoard}</button>
          <button type="button" className="primary" data-action="again" disabled={!online} onClick={onAgain}>{t.playAgain}</button>
        </div>
      </div>
    </div>
  );
}

function TicketResult({ id, done }: { id: TicketId; done: boolean }) {
  const tk = ticketOf(id);
  if (!tk) return null;
  return (
    <li className={done ? 'done' : 'failed'}>
      <i aria-hidden="true">{done ? '✓' : '✗'}</i>
      <span>{t.ticketName(cityName(tk.a), cityName(tk.b))}</span>
      <b>{done ? t.endingTicketDone(tk.points) : t.endingTicketFailed(tk.points)}</b>
    </li>
  );
}

/** Small stories for the talk after the Game. */
function factsOf(s: SeatState): [string, string][] {
  const facts: [string, string][] = [];
  const claimed = US_MAP.routes.filter((r) => s.view.claims[r.id]);
  const longest = claimed.reduce<(typeof claimed)[number] | null>((best, r) => (best && best.length >= r.length ? best : r), null);
  if (longest) facts.push([t.factLongestRoute, t.factBy(nameOf(s, s.view.claims[longest.id]!), t.routeName(cityName(longest.a), cityName(longest.b)))]);
  const counts = s.seats.map((p) => ({ id: p.id, n: claimed.filter((r) => s.view.claims[r.id] === p.id).length })).sort((a, b) => b.n - a.n);
  if (counts[0] && counts[0].n > 0) facts.push([t.factMostRoutes, t.factBy(nameOf(s, counts[0].id), t.factRoutes(counts[0].n))]);
  const tickets = (s.final ?? []).flatMap((x) => x.ticketsCompleted.map((id) => ({ player: x.player, tk: ticketOf(id)! }))).sort((a, b) => b.tk.points - a.tk.points);
  if (tickets[0]) facts.push([t.factTicket, t.factBy(nameOf(s, tickets[0].player), t.ticketName(cityName(tickets[0].tk.a), cityName(tickets[0].tk.b)))]);
  facts.push([t.factTurns, String(s.turns)]);
  return facts;
}
