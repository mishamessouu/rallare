// The tutorial page: the real table on a small scripted Game, with the foreman
// on top. Every Action goes through the real Rules in this browser.
import { useEffect, useMemo, useState } from 'react';
import { App } from '../App.js';
import { Coach } from './coach.js';
import { markTutorialSeen } from './seen.js';
import { TutorialRoom } from './tutorial-room.js';
import './tutorial.css';

export default function TutorialPage() {
  const [round, setRound] = useState(0);
  return <Lesson key={round} onAgain={() => setRound((n) => n + 1)} />;
}

function Lesson({ onAgain }: { onAgain: () => void }) {
  const leave = () => { markTutorialSeen(); location.assign('/'); };
  const room = useMemo(() => new TutorialRoom({ onAgain, onLeave: leave }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    Object.assign(window, { __tutorial: room });
    const off = room.subscribe(() => { if (room.coach.atEnd) markTutorialSeen(); });
    return () => { off(); room.stop(); };
  }, [room]);
  return (
    <div className="tutorial" data-tutorial>
      <App room={room} />
      <Coach room={room} onAgain={onAgain} onLeave={markTutorialSeen} />
    </div>
  );
}
