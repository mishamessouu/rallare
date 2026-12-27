// The way in: the address decides the page. The words come first and the 3D
// Board follows, so a slow connection still has something to read and click.
import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Home, rememberRoom } from './home.js';
import { codeFromPath, isRoomPath } from './room-link.js';
import { RoomClient, useRoom } from './room.js';
import { Optional, Rescue } from './safety.js';
import { sound } from './sound.js';
import './fonts.css';
import './style.css';
import './home.css';

const loadApp = () => import('./App.js');
const App = lazy(() => loadApp().then((m) => ({ default: m.App })));
const Backdrop = lazy(() => import('./backdrop.js'));
const TutorialPage = lazy(() => import('./tutorial/page.js'));

/** Takes the loading look in index.html away once a real page is on screen. */
function Arrived() {
  useEffect(() => {
    const boot = document.getElementById('boot');
    boot?.classList.add('gone');
    const timer = setTimeout(() => boot?.remove(), 500);
    return () => clearTimeout(timer);
  }, []);
  return null;
}

/** The Board behind the words is decoration: the page works without it. */
function Behind() {
  return <Optional><Suspense fallback={null}><Backdrop /></Suspense></Optional>;
}

/** Without a `code` the Join link was damaged: the page says that there is no such Room. */
function RoomPage({ code }: { code: string | null }) {
  const [room] = useState(() => {
    const client = new RoomClient(code);
    client.connect();
    return client;
  });
  const snap = useRoom(room);
  const playing = snap.state !== null;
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
  return (
    <>
      {playing ? null : <Behind />}
      <Suspense fallback={null}><App room={room} /><Arrived /></Suspense>
    </>
  );
}

function Pages() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    // Back and forward change the Room too, so start clean.
    const onPop = () => location.reload();
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const code = codeFromPath(path);
  if (code || isRoomPath(path)) return <RoomPage key={code} code={code} />;
  if (/^\/tutorial\/?$/.test(path)) return <Suspense fallback={null}><TutorialPage /><Arrived /></Suspense>;
  const enter = (next: string) => {
    history.pushState(null, '', `/r/${next}`);
    setPath(`/r/${next}`);
  };
  return <><Behind /><Home onEnter={enter} onIdle={() => void loadApp()} /><Arrived /></>;
}

createRoot(document.getElementById('root')!).render(<Rescue><Pages /></Rescue>);
