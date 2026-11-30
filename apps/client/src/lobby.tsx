// The Claytable Room screens before the Game starts: Join screen (for friends
// opening the single Join link), the Lobby (copy link, pick name & colour,
// Ready, quick-start rules & 5-min tutorial, Host starts), and the Gone screen.
import { useEffect, useState } from 'react';
import type { Gone, LobbyErrorCode, LobbyState } from '../../hotseat/online/protocol.js';
import { joinLink, NAME_MAX, room2dPath } from '../../hotseat/src/room-link.js';
import { Logo } from './hud.js';
import { t } from './messages.js';
import type { RoomClient } from './room.js';

export function JoinScreen({ room, lobby, error, onOpenRules }: {
  room: RoomClient;
  lobby: LobbyState;
  error: LobbyErrorCode | null;
  onOpenRules: () => void;
}) {
  const [name, setName] = useState('');
  useEffect(() => {
    document.body.dataset.screen = 'join';
    document.title = t.tab(t.tabLobby(lobby.code), t.game);
  }, [lobby.code]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    room.sendLobby({ type: 'join', name: name.trim() });
  };

  return (
    <div className="lobby-shell">
      <div className="panel lobby-card">
        <div className="lobby-brand">
          <div className="logo"><Logo /></div>
          <div>
            <small>{t.look}</small>
            <h1>{t.roomTitle(lobby.code)}</h1>
          </div>
          <span className="seat-pill">{t.seatCount(lobby.seats.length, lobby.maxSeats)}</span>
        </div>

        <p className="lobby-sub">{t.joinSubtitle}</p>
        {lobby.seats.length > 0 ? (
          <p className="lobby-present">{t.alreadyInRoom(t.and(lobby.seats.map((s) => s.name)))}</p>
        ) : null}

        <div className="learn-banner">
          <div>
            <strong>{t.learnBannerTitle}</strong>
            <p>{t.learnBannerBody}</p>
          </div>
          <div className="learn-actions">
            <a className="tutorial-cta" href="tutorial" target="_blank" rel="noopener noreferrer" data-learn>{t.learnButton}</a>
            <button type="button" className="ghost small" onClick={onOpenRules}>{t.rulesButton}</button>
          </div>
        </div>

        <form className="join-form" onSubmit={submit}>
          <label className="field">
            <span>{t.yourName}</span>
            <input
              type="text"
              data-join-name
              value={name}
              maxLength={NAME_MAX}
              placeholder={t.namePlaceholder}
              autoFocus
              required
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button type="submit" className="primary big" data-action="join">{t.joinRoom}</button>
        </form>

        {error ? <p className="alert" role="alert" data-error>{t.lobbyErrors[error]}</p> : null}

        <div className="lobby-links">
          <a className="subtle-link" href={`/${room2dPath(lobby.code)}`}>{t.board2d}</a>
        </div>
      </div>
    </div>
  );
}

export function LobbyScreen({ room, lobby, error, onOpenRules }: {
  room: RoomClient;
  lobby: LobbyState;
  error: LobbyErrorCode | null;
  onOpenRules: () => void;
}) {
  const me = lobby.seats.find((s) => s.id === lobby.you);
  const isHost = lobby.you === lobby.host;
  const hostSeat = lobby.seats.find((s) => s.id === lobby.host);
  const [name, setName] = useState(me?.name ?? '');
  const [copied, setCopied] = useState(false);
  const link = joinLink(lobby.code);

  useEffect(() => {
    if (me) setName(me.name);
  }, [me?.name]);

  useEffect(() => {
    document.body.dataset.screen = 'lobby';
    document.title = t.tab(t.tabLobby(lobby.code), t.game);
  }, [lobby.code]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); } catch { /* clipboard unavailable */ }
    setCopied(true);
    setTimeout(() => setCopied(false), 2600);
  };

  const unready = lobby.seats.filter((s) => !s.ready).map((s) => s.name);
  const canStart = isHost && lobby.seats.length >= lobby.minPlayers && unready.length === 0;
  const statusLine = lobby.seats.length < lobby.minPlayers
    ? t.lobbyNeedPlayers(lobby.minPlayers)
    : !me?.ready
      ? t.lobbyGetReady
      : unready.length > 0
        ? t.lobbyWaitingReady(t.and(unready))
        : isHost
          ? t.lobbyAllReady
          : t.lobbyWaitingHost(hostSeat?.name ?? t.hostBadge);

  const openCount = Math.max(0, lobby.maxSeats - lobby.seats.length);

  return (
    <div className="lobby-shell" style={{ ['--player' as string]: me?.color ?? '#2f7d73' }}>
      <div className="panel lobby-card wide">
        <div className="lobby-brand">
          <div className="logo"><Logo /></div>
          <div>
            <small>{t.look}</small>
            <h1>{t.roomTitle(lobby.code)}</h1>
          </div>
          <span className="seat-pill">{t.seatCount(lobby.seats.length, lobby.maxSeats)}</span>
          <div className="lobby-head-actions">
            <button type="button" className="ghost small" data-action="rules" onClick={onOpenRules}>{t.rulesButton}</button>
            <a className="ghost small link-btn" href="tutorial" target="_blank" rel="noopener noreferrer" data-learn>{t.learnButton}</a>
          </div>
        </div>

        <div className="invite-box">
          <div className="invite-row">
            <input type="text" readOnly value={link} data-join-link onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="primary" data-action="copy" onClick={() => void copy()}>
              {copied ? t.copiedLink : t.copyLink}
            </button>
          </div>
          <p className="hint">{t.inviteHint}</p>
        </div>

        <div className="lobby-grid">
          <div className="lobby-col">
            <ul className="seats-list">
              {lobby.seats.map((seat) => {
                const mine = seat.id === lobby.you;
                return (
                  <li key={seat.id} className={`seat-row${mine ? ' mine' : ''}${seat.ready ? ' ready' : ''}`} style={{ ['--seat' as string]: seat.color }} data-lobby-seat={seat.id}>
                    <span className="seat-swatch" style={{ background: seat.color }} />
                    <span className="seat-name">
                      {seat.name}
                      {mine ? <small> ({t.youBadge})</small> : null}
                    </span>
                    {seat.id === lobby.host ? <span className="host-tag">{t.hostBadge}</span> : null}
                    <span className={`online${seat.connected ? ' on' : ''}`} title={seat.connected ? t.connected : t.notConnectedSeat} />
                    <span className="ready-pill">{seat.ready ? t.readyBadge : t.notReadyBadge}</span>
                    {isHost && !mine ? (
                      <button type="button" className="ghost tiny" data-remove={seat.id} onClick={() => room.sendLobby({ type: 'remove', seat: seat.id })}>
                        {t.removeSeat}
                      </button>
                    ) : null}
                  </li>
                );
              })}
              {Array.from({ length: openCount }, (_, i) => (
                <li key={`open-${i}`} className="seat-row empty">
                  <span className="seat-swatch empty" />
                  <span className="seat-name">{t.openSeat}</span>
                </li>
              ))}
            </ul>

            {me ? (
              <div className="me-controls">
                <form className="rename-row" onSubmit={(e) => { e.preventDefault(); if (name.trim() && name.trim() !== me.name) room.sendLobby({ type: 'name', name: name.trim() }); }}>
                  <label className="field">
                    <span>{t.yourName}</span>
                    <input type="text" data-my-name value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} />
                  </label>
                  <button type="submit" className="ghost" disabled={!name.trim() || name.trim() === me.name}>{t.saveName}</button>
                </form>

                <div className="color-picker">
                  <span className="field-label">{t.chooseColor}</span>
                  <div className="swatches">
                    {lobby.colors.map((hex) => {
                      const holder = lobby.seats.find((s) => s.color === hex);
                      const mine = holder?.id === me.id;
                      const taken = Boolean(holder && !mine);
                      return (
                        <button
                          key={hex}
                          type="button"
                          data-color={hex}
                          className={`swatch-btn${mine ? ' chosen' : ''}`}
                          disabled={taken}
                          title={taken ? t.colorTaken(holder!.name) : t.playerColors[hex] ?? hex}
                          onClick={() => room.sendLobby({ type: 'color', color: hex })}
                        >
                          <span className="swatch-dot" style={{ background: hex }} />
                          <span>{t.playerColors[hex] ?? hex}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          <aside className="quick-start">
            <h2>{t.quickStartTitle}</h2>
            <ol>
              {t.quickStartSteps.map((step) => <li key={step}>{step}</li>)}
            </ol>
            <div className="quick-start-actions">
              <a className="tutorial-cta" href="tutorial" target="_blank" rel="noopener noreferrer">{t.learnButton}</a>
              <button type="button" className="ghost small" onClick={onOpenRules}>{t.rulesButton}</button>
            </div>
          </aside>
        </div>

        {error ? <p className="alert" role="alert" data-error>{t.lobbyErrors[error]}</p> : null}

        <div className="lobby-footer">
          <p className="lobby-status" data-lobby-status>{statusLine}</p>
          <div className="lobby-actions">
            {!isHost ? (
              <button type="button" className="ghost" data-action="leave" onClick={() => room.sendLobby({ type: 'leave' })}>{t.leaveRoom}</button>
            ) : null}
            {me ? (
              <button
                type="button"
                className={me.ready ? 'ghost ready-on' : 'primary'}
                data-action="ready"
                onClick={() => room.sendLobby({ type: 'ready', ready: !me.ready })}
              >
                {me.ready ? t.readyDone : t.markReady}
              </button>
            ) : null}
            {isHost ? (
              <button
                type="button"
                className="primary start-btn"
                data-action="start"
                disabled={!canStart}
                onClick={() => room.sendLobby({ type: 'start' })}
              >
                {t.startGame}
              </button>
            ) : null}
          </div>
        </div>

        <div className="lobby-links">
          <a className="subtle-link" href={`/${room2dPath(lobby.code)}`}>{t.board2d}</a>
        </div>
      </div>
    </div>
  );
}

export function GoneScreen({ reason }: { reason: Gone['reason'] }) {
  useEffect(() => {
    document.body.dataset.screen = 'gone';
    document.title = t.tab(t.goneTitle[reason], t.game);
  }, [reason]);

  return (
    <div className="lobby-shell">
      <div className="panel lobby-card center">
        <div className="logo center-logo"><Logo /></div>
        <h1>{t.goneTitle[reason]}</h1>
        <p className="lobby-sub">{t.goneBody[reason]}</p>
        <a className="primary link-primary" href="/">{t.backHome}</a>
      </div>
    </div>
  );
}
