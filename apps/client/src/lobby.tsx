// The Room before its Game: the Join screen for a friend with the link, the
// Lobby with its four Seats, and the screens for a Room you cannot be in.
// The live Board stands behind all of them (main.tsx).
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import type { GoneReason, LobbyErrorCode, LobbySeat, LobbyState, RoomLink } from './table-state.js';
import { TrainIcon, Wordmark } from './brand.js';
import { once } from './double-click.js';
import { joinLink, loadName, loadToken, NAME_MAX, saveName, tutorialPath } from './room-link.js';
import { t } from './messages.js';
import { sound } from './sound.js';
import './home.css';
import './lobby.css';

interface ScreenProps {
  room: RoomLink;
  lobby: LobbyState;
  error: LobbyErrorCode | null;
  onOpenRules: () => void;
}

function useScreen(name: string, title: string) {
  useEffect(() => {
    document.body.dataset.screen = name;
    document.title = t.tab(title, t.game);
  }, [name, title]);
}

/** The Connection is lost: say so, because nothing on this screen can be sent now. */
function Offline() {
  return <div className="offline" role="status" data-offline>{t.reconnecting}</div>;
}

function Learn({ code, onOpenRules }: { code: string; onOpenRules: () => void }) {
  return (
    <nav className="lobby-learn">
      <a href={tutorialPath(code)} target="_blank" rel="noopener" data-learn>{t.learnLink}</a>
      <button type="button" data-action="rules" onClick={onOpenRules}>{t.rulesButton}</button>
    </nav>
  );
}

export function JoinScreen({ room, lobby, error, onOpenRules }: ScreenProps) {
  const [name, setName] = useState(loadName);
  const [missing, setMissing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const host = lobby.seats.find((s) => s.id === lobby.host);
  const full = lobby.seats.length >= lobby.maxSeats;
  const { online } = room.current;
  useScreen('join', t.tabLobby(lobby.code));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) { setMissing(true); input.current?.focus(); return; }
    saveName(clean);
    // This person took a Seat in another tab: come back as the same Guest, not as a second one.
    if (loadToken(lobby.code)) { location.reload(); return; }
    sound.play('click');
    room.sendLobby({ type: 'join', name: clean });
  };

  return (
    <main className="lobby small">
      {online ? null : <Offline />}
      <a className="lobby-mark" href="/"><Wordmark /></a>
      <section className="lobby-sheet join">
        {lobby.seats.length > 0 ? (
          <div className="join-trains" aria-hidden="true">
            {lobby.seats.map((s) => <TrainIcon key={s.id} color={s.color} />)}
          </div>
        ) : null}
        <h1>{full ? t.joinFullTitle : host ? t.joinTitle(host.name) : t.joinTitleEmpty}</h1>
        {lobby.seats.length > 1 ? <p>{t.alreadyInRoom(t.and(lobby.seats.map((s) => s.name)), true)}</p> : null}
        {full ? (
          <>
            <p>{t.joinFullText}</p>
            <a className="clay-button" href="/">{t.createRoom}</a>
          </>
        ) : (
          <form onSubmit={submit}>
            <label htmlFor="join-name">{t.yourName}</label>
            <input
              id="join-name"
              ref={input}
              data-join-name
              className={missing ? 'wrong' : ''}
              value={name}
              maxLength={NAME_MAX}
              placeholder={t.namePlaceholder}
              autoComplete="nickname"
              spellCheck={false}
              autoFocus
              onChange={(e) => { setName(e.target.value); setMissing(false); }}
            />
            <button type="submit" className="clay-button" data-action="join" disabled={!online}>{t.joinRoom}</button>
            {missing ? <p className="lobby-error" role="alert">{t.needName}</p> : null}
          </form>
        )}
        {error ? <p className="lobby-error" role="alert" data-error>{t.lobbyErrors[error]}</p> : null}
      </section>
      <Learn code={lobby.code} onOpenRules={onOpenRules} />
    </main>
  );
}

export function LobbyScreen({ room, lobby, error, onOpenRules }: ScreenProps) {
  const { seats } = lobby;
  const { online } = room.current;
  const me = seats.find((s) => s.id === lobby.you);
  const isHost = lobby.you === lobby.host;
  const waiting = seats.filter((s) => !s.ready).map((s) => s.name);
  const away = seats.find((s) => !s.connected && !s.ready);
  const enough = seats.length >= lobby.minPlayers;
  const allReady = enough && waiting.length === 0;
  useScreen('lobby', t.tabLobby(lobby.code));

  // A friend who sits down is an event: a sound here, and their train rolls in (lobby.css).
  const taken = useRef(seats.length);
  useEffect(() => {
    if (seats.length > taken.current) sound.play('join');
    taken.current = seats.length;
  }, [seats.length]);

  const status = !enough ? t.lobbyNeedPlayers
    : me && !me.ready ? t.lobbyGetReady
      : isHost && away ? t.lobbyAway(away.name)
      : waiting.length > 0 ? t.lobbyWaitingReady(t.and(waiting))
        : isHost ? t.lobbyAllReady
          : t.lobbyWaitingHost(seats.find((s) => s.id === lobby.host)?.name ?? t.hostBadge);
  const startLabel = !enough ? t.startNeedPlayers : waiting.length > 0 ? t.startNeedReady(waiting) : t.startGame;

  return (
    <main className="lobby">
      {online ? null : <Offline />}
      <header className="lobby-top">
        <a className="lobby-mark" href="/"><Wordmark /></a>
        <Learn code={lobby.code} onOpenRules={onOpenRules} />
      </header>
      <fieldset className="lobby-sheet" disabled={!online}>
        <Invite code={lobby.code} />
        <ul className="lobby-seats">
          {Array.from({ length: lobby.maxSeats }, (_, i) => {
            const seat = seats[i];
            return seat
              ? <Plate key={seat.id} seat={seat} mine={seat.id === lobby.you} host={seat.id === lobby.host} canClear={isHost && seat.id !== lobby.you} room={room} />
              : <li key={`open-${i}`} className="lobby-seat open"><TrainIcon ghost color="" /><strong>{t.openSeat}</strong></li>;
          })}
        </ul>
        {me ? <Colors lobby={lobby} me={me} room={room} /> : null}
        {error ? <p className="lobby-error" role="alert" data-error>{t.lobbyErrors[error]}</p> : null}
        <footer className="lobby-go">
          <p data-lobby-status aria-live="polite">{status}</p>
          {isHost ? null : <button type="button" className="clay-button quiet" data-action="leave" onClick={() => room.sendLobby({ type: 'leave' })}>{t.leaveRoom}</button>}
          {me && !(isHost && me.ready) ? (
            <button
              type="button"
              className={`clay-button ${me.ready ? 'quiet' : 'green'}`}
              data-action="ready"
              onClick={once(() => { sound.play('click'); room.sendLobby({ type: 'ready', ready: !me.ready }); })}
            >
              {me.ready ? t.notReadyYet : t.markReady}
            </button>
          ) : null}
          {isHost ? (
            <button type="button" className={`clay-button start${allReady ? ' go' : ''}`} data-action="start" disabled={!allReady} onClick={() => room.sendLobby({ type: 'start' })}>
              {startLabel}
            </button>
          ) : null}
        </footer>
      </fieldset>
    </main>
  );
}

/** The one way to bring friends: the Join link. A phone opens its own share sheet, a computer copies. */
function Invite({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  /** The browser refused to copy: the link stands there to copy by hand. */
  const [byHand, setByHand] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const link = joinLink(code);
  const share = typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // No clipboard here: show and select the link. Then the older command may copy it, or else the person can.
      flushSync(() => setByHand(true));
      field.current?.select();
      if (!document.execCommand('copy')) return;
    }
    setByHand(false);
    sound.play('click');
    setCopied(true);
    setTimeout(() => setCopied(false), 2400);
  };

  return (
    <div className={`lobby-invite${byHand ? ' by-hand' : ''}`}>
      <div className="lobby-invite-words">
        <h1>{t.inviteTitle}</h1>
        <p>{t.inviteHint} <b data-room-code>{code}</b></p>
      </div>
      <input ref={field} readOnly value={link} data-join-link aria-label={t.inviteTitle} onFocus={(e) => e.currentTarget.select()} />
      {share ? (
        <button type="button" className="clay-button" data-action="share" onClick={() => void navigator.share({ title: t.pageTitle, text: t.shareText, url: link }).catch(() => {})}>{t.shareLink}</button>
      ) : null}
      <button type="button" className={`clay-button${copied ? ' green' : share ? ' quiet' : ''}`} data-action="copy" onClick={() => void copy()}>
        {copied ? t.copiedLink : t.copyLink}
      </button>
      {byHand ? <p className="lobby-error" role="alert">{t.copyByHand}</p> : null}
    </div>
  );
}

function Plate({ seat, mine, host, canClear, room }: { seat: LobbySeat; mine: boolean; host: boolean; canClear: boolean; room: RoomLink }) {
  const state = !seat.connected ? 'away' : seat.ready ? 'ready' : 'waiting';
  return (
    <li className={`lobby-seat ${state}${mine ? ' mine' : ''}`} style={{ '--seat': seat.color } as CSSProperties} data-lobby-seat={seat.id}>
      {/* A new colour is a new train: it rolls in again. */}
      <TrainIcon key={seat.color} color={seat.color} />
      {mine ? <MyName name={seat.name} room={room} /> : <strong className="lobby-seat-name">{seat.name}</strong>}
      <span className="lobby-seat-tags">
        {mine ? <span>{t.youBadge}</span> : null}
        {host ? <span>{t.hostBadge}</span> : null}
        <span className="lobby-seat-state">{state === 'away' ? t.awayBadge : state === 'ready' ? t.readyBadge : t.notReadyBadge}</span>
      </span>
      {canClear ? (
        <button type="button" className="lobby-seat-clear" data-remove={seat.id} title={t.removeSeat(seat.name)} aria-label={t.removeSeat(seat.name)} onClick={() => room.sendLobby({ type: 'remove', seat: seat.id })}>
          <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
        </button>
      ) : null}
    </li>
  );
}

/** Your own name is a field on your plate: type, then Enter or click away. */
function MyName({ name, room }: { name: string; room: RoomLink }) {
  const [draft, setDraft] = useState(name);
  const { online } = room.current;
  // A name typed while the Connection was lost never arrived: show the real one.
  useEffect(() => setDraft(name), [name, online]);
  const save = () => {
    const clean = draft.trim();
    if (!clean) { setDraft(name); return; }
    if (clean === name) return;
    saveName(clean);
    room.sendLobby({ type: 'name', name: clean });
  };
  return (
    <form className="lobby-seat-name" onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); }}>
      <input data-my-name aria-label={t.yourName} value={draft} maxLength={NAME_MAX} spellCheck={false} onChange={(e) => setDraft(e.target.value)} onBlur={save} />
    </form>
  );
}

function Colors({ lobby, me, room }: { lobby: LobbyState; me: LobbySeat; room: RoomLink }) {
  return (
    <div className="lobby-colors">
      <h2>{t.chooseColor}</h2>
      {lobby.colors.map((hex) => {
        const holder = lobby.seats.find((s) => s.color === hex);
        const mine = holder?.id === me.id;
        const name = t.playerColors[hex] ?? hex;
        return (
          <button
            key={hex}
            type="button"
            data-color={hex}
            className={mine ? 'chosen' : ''}
            aria-pressed={mine}
            disabled={Boolean(holder && !mine)}
            title={holder && !mine ? t.colorTaken(holder.name) : name}
            onClick={() => { if (!mine) { sound.play('click'); room.sendLobby({ type: 'color', color: hex }); } }}
          >
            <TrainIcon color={hex} />
            <span>{holder && !mine ? holder.name : name}</span>
          </button>
        );
      })}
    </div>
  );
}

export function GoneScreen({ reason }: { reason: GoneReason }) {
  useScreen('gone', t.goneTitle[reason]);
  return (
    <main className="lobby small">
      <a className="lobby-mark" href="/"><Wordmark /></a>
      <section className="lobby-sheet join">
        <div className="join-trains leaving" aria-hidden="true"><TrainIcon color="#5b6b8c" /></div>
        <h1>{t.goneTitle[reason]}</h1>
        <p>{t.goneBody[reason]}</p>
        <div className="gone-next">
          {/* A Room in a Game lets this page in by itself when the Game is over. */}
          {reason === 'playing' ? null : <button type="button" className="clay-button quiet" data-action="retry" onClick={() => location.reload()}>{t.goneRetry[reason]}</button>}
          <a className="clay-button" href="/">{t.createRoom}</a>
        </div>
      </section>
    </main>
  );
}
