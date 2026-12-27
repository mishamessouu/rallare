// The tutorial page: the real table on a small scripted Game, with the foreman
// on top. Every Action goes through the real Rules in this browser.
import { useEffect, useMemo, useState } from 'react';
import { App } from '../App.js';
import { cleanCode } from '../room-link.js';
import { Coach } from './coach.js';
import { TutorialRoom } from './tutorial-room.js';
import './tutorial.css';

export default function TutorialPage() {
  const [round, setRound] = useState(0);
  return <Lesson key={round} onAgain={() => setRound((n) => n + 1)} />;
}

function Lesson({ onAgain }: { onAgain: () => void }) {
  // Opened from a Lobby: the friends are waiting there.
  const [code] = useState(() => cleanCode(new URLSearchParams(location.search).get('room') ?? ''));
  const exit = code ? `/r/${code}` : '/';
  const room = useMemo(() => new TutorialRoom({ onAgain, onLeave: () => location.assign(exit) }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    Object.assign(window, { __tutorial: room });
    return () => room.stop();
  }, [room]);
  return (
    <div className="tutorial" data-tutorial>
      <App room={room} exit={exit} />
      <Coach room={room} onAgain={onAgain} exit={exit} hasRoom={code !== null} />
    </div>
  );
}
