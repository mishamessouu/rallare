// Development only, never built: the Room screens on a pretend Room, with no server.
//   /sandbox-lobby.html?guests=2&you=0      guests 0 to 4, you = your place, or -1 to see the Join screen
//   /sandbox-lobby.html?gone=noRoom         noRoom, playing, removed, left
//   &still   nobody joins or gets Ready by themselves
import { lazy, StrictMode, Suspense, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { GoneScreen, JoinScreen, LobbyScreen } from './lobby.js';
import { useRoom } from './room.js';
import { RulesModal } from './rules-modal.js';
import type { GoneReason, LobbyRequest, LobbySeat, LobbyState, RoomLink, RoomSnapshot } from './table-state.js';
import { PLAYER_COLORS as COLORS } from '../../server/src/protocol.js';
import './fonts.css';
import './style.css';

const Backdrop = lazy(() => import('./backdrop.js'));
const params = new URLSearchParams(location.search);
const NAMES = ['Anna', 'Bea', 'Cem', 'Maximiliana von D'];
const guests = Number(params.get('guests') ?? 1);
const you = Number(params.get('you') ?? 0);
const seat = (i: number): LobbySeat => ({ id: `g${i}`, name: NAMES[i]!, color: COLORS[i]!, ready: i === 0 || (i !== you && i % 2 === 1), connected: i !== 3 });

class PretendRoom implements RoomLink {
  private readonly listeners = new Set<() => void>();
  current: RoomSnapshot = {
    code: 'KXMRT', lobbyError: null, gone: params.get('gone') as GoneReason | null, state: null, online: true, attempts: 0, problem: null, version: 1,
    lobby: { code: 'KXMRT', you: you >= 0 ? `g${you}` : null, host: 'g0', seats: Array.from({ length: guests }, (_, i) => seat(i)), maxSeats: 4, minPlayers: 2, colors: COLORS },
  };
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  lobby(change: (l: LobbyState) => Partial<LobbyState>): void {
    this.current = { ...this.current, lobby: { ...this.current.lobby!, ...change(this.current.lobby!) } };
    for (const listener of this.listeners) listener();
  }
  sendLobby(m: LobbyRequest): void {
    const mine = (patch: Partial<LobbySeat>) => this.lobby((l) => ({ seats: l.seats.map((s) => (s.id === l.you ? { ...s, ...patch } : s)) }));
    if (m.type === 'name') mine({ name: m.name });
    if (m.type === 'color') mine({ color: m.color });
    if (m.type === 'ready') mine({ ready: m.ready });
    if (m.type === 'remove') this.lobby((l) => ({ seats: l.seats.filter((s) => s.id !== m.seat) }));
    if (m.type === 'join') this.lobby((l) => ({ you: 'me', seats: [...l.seats, { ...seat(l.seats.length), id: 'me', name: m.name, ready: false }] }));
  }
  send(): boolean { return false; }
  playAgain(): void {}
  backToLobby(): void {}
  refuse(): void {}
}

const room = new PretendRoom();
if (!params.has('still')) {
  setInterval(() => room.lobby((l) => {
    const slow = l.seats.find((s) => !s.ready && s.id !== l.you);
    if (slow) return { seats: l.seats.map((s) => (s === slow ? { ...s, ready: true } : s)) };
    return l.seats.length < 4 ? { seats: [...l.seats, { ...seat(l.seats.length), ready: false, connected: true }] } : {};
  }), 2500);
}

function Screens() {
  const snap = useRoom(room);
  const [rules, setRules] = useState(params.has('rules'));
  const props = { room, lobby: snap.lobby!, error: snap.lobbyError, onOpenRules: () => setRules(true) };
  return (
    <>
      <Suspense fallback={null}><Backdrop /></Suspense>
      {snap.gone ? <GoneScreen reason={snap.gone} /> : snap.lobby!.you === null ? <JoinScreen {...props} /> : <LobbyScreen {...props} />}
      {rules ? <RulesModal onClose={() => setRules(false)} /> : null}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Screens /></StrictMode>);
