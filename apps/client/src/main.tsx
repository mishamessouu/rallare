// The way in: the address decides the page. The words come first and the 3D
// Board follows, so a slow connection still has something to read and click.
import { useEffect, useLayoutEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Home, rememberRoom } from './home.js';
import { later } from './later.js';
import { codeFromPath, isRoomPath } from './room-link.js';
import { RoomClient, useRoom } from './room.js';
import { Optional, Rescue } from './safety.js';
import { sound } from './sound.js';
import './fonts.css';
import './style.css';
import './home.css';

const loadApp = () => import('./App.js');
const App = later<{ room: RoomClient }>(() => loadApp().then((m) => ({ room }) => <><m.App room={room} /><Arrived /></>));
const Backdrop = later(() => import('./backdrop.js').then((m) => m.default));
const TutorialPage = later(() => import('./tutorial/page.js').then((m) => () => <><m.default /><Arrived /></>));

/** Takes the loading look in index.html away once a real page is on screen. */
function Arrived() {
  // At once: without a graphics card a fade over the whole screen takes the time that the Board needs to open.
  useLayoutEffect(() => document.getElementById('boot')?.remove(), []);
  return null;
}

/** The Board behind the words is decoration: the page works without it. */
function Behind() {
  return <Optional><Backdrop /></Optional>;
}

/** Without a `code` the Join link was damaged: the page says that there is no such Room. `onPlaying` hears when the table takes the screen, and when it leaves. */
function RoomPage({ code, onPlaying }: { code: string | null; onPlaying: (playing: boolean) => void }) {
  const [room] = useState(() => {
    const client = new RoomClient(code);
    client.connect();
    return client;
  });
  const snap = useRoom(room);
  const playing = snap.state !== null;
  useLayoutEffect(() => onPlaying(playing), [playing, onPlaying]);
  const inLobby = snap.lobby !== null && !playing;
  const seated = playing || Boolean(snap.lobby?.you);
  useEffect(() => { if (seated && code) rememberRoom(code); }, [seated, code]);
  // Everybody at the table hears the Game start, not only the Host.
  const [wasInLobby, setWasInLobby] = useState(false);
  useEffect(() => {
    if (inLobby) setWasInLobby(true);
    else if (playing && wasInLobby) { setWasInLobby(false); sound.play('start'); }
  }, [inLobby, playing, wasInLobby]);
  // Play again says it all: back in the Lobby this person is Ready at once.
  const atEnd = Boolean(snap.state?.final);
  const [again, setAgain] = useState(false);
  useEffect(() => {
    if (atEnd) setAgain(true);
    else if (inLobby && again) { setAgain(false); room.sendLobby({ type: 'ready', ready: true }); }
  }, [atEnd, inLobby, again, room]);
  return <App room={room} />;
}

function Pages() {
  const [path, setPath] = useState(location.pathname);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    // Back and forward change the Room too, so start clean.
    const onPop = () => location.reload();
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const code = codeFromPath(path);
  if (/^\/tutorial\/?$/.test(path)) return <TutorialPage />;
  const enter = (next: string) => {
    history.pushState(null, '', `/r/${next}`);
    setPath(`/r/${next}`);
  };
  // The same Board stays from the front page to the Lobby: a new one would open again.
  return (
    <>
      {playing ? null : <Behind />}
      {code || isRoomPath(path) ? <RoomPage key={code} code={code} onPlaying={setPlaying} /> : <><Home onEnter={enter} onIdle={() => void loadApp()} /><Arrived /></>}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Rescue><Pages /></Rescue>);
