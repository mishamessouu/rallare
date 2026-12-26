// Development only, never built: the real table screens on a local Game, with
// no server. Start it with `npm run dev -w apps/client`, then open
// /sandbox.html?seed=7&players=3&turns=40&pace=900
//   seed     the Seed (default 7)
//   players  2 to 4 (default 3)
//   turns    play this many Turns first; 999 plays to the end
//   pace     milliseconds between two Actions of the others (default 900, 0 = they never act)
import { createRoot } from 'react-dom/client';
import { US_MAP } from '@rallare/maps';
import { App } from './App.js';
import { Host } from './local/host.js';
import { fastForward, LOCAL_SEATS, LocalRoom } from './local/local-room.js';
import './fonts.css';
import './style.css';

const params = new URLSearchParams(location.search);
const number = (name: string, fallback: number) => Number(params.get(name) ?? fallback);
const host = new Host(US_MAP, LOCAL_SEATS.slice(0, number('players', 3)), number('seed', 7));
fastForward(host, number('turns', 0));
const pace = number('pace', 900);
const room = new LocalRoom(host, { you: 's0', pace: pace > 0 ? pace : null, onAgain: () => location.reload() });
Object.assign(window, { __room: room });
createRoot(document.getElementById('root')!).render(<App room={room} />);
