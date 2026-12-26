// The way in: the address decides the page. The words come first and the 3D
// Board follows, so a slow connection still has something to read and click.
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Home } from './home.js';
import { codeFromPath } from './room-link.js';
import { RoomClient, useRoom } from './room.js';
import { sound } from './sound.js';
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

/** The Board behind the words is decoration: without WebGL the page works without it. */
class Optional extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override render() { return this.state.failed ? null : this.props.children; }
}

function Behind() {
  return <Optional><Suspense fallback={null}><Backdrop /></Suspense></Optional>;
}

function RoomPage({ code }: { code: string }) {
  const [room] = useState(() => {
    const client = new RoomClient(code, location.hash);
    if (location.hash) history.replaceState(null, '', location.pathname);
    client.connect();
    return client;
  });
  const snap = useRoom(room);
  const playing = snap.state !== null;
  const inLobby = snap.lobby !== null && !playing;
  // Everybody at the table hears the Game start, not only the Host.
  const [wasInLobby, setWasInLobby] = useState(false);
  useEffect(() => {
    if (inLobby) setWasInLobby(true);
    else if (playing && wasInLobby) { setWasInLobby(false); sound.play('start'); }
  }, [inLobby, playing, wasInLobby]);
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
  if (code) return <RoomPage key={code} code={code} />;
  if (/^\/tutorial\/?$/.test(path)) return <Suspense fallback={null}><TutorialPage /><Arrived /></Suspense>;
  const enter = (next: string) => {
    history.pushState(null, '', `/r/${next}`);
    setPath(`/r/${next}`);
  };
  return <><Behind /><Home onEnter={enter} onIdle={() => void loadApp()} /><Arrived /></>;
}

createRoot(document.getElementById('root')!).render(<Pages />);
