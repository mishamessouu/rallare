import { createRoot } from 'react-dom/client';
import { codeFromPath } from '../../hotseat/src/room-link.js';
import { App } from './App.js';
import { RoomClient } from './room.js';
import './style.css';

// The Room address is `/r/<Room code>`. If the front page passed the Host's token
// in the URL fragment (for browsers without storage), store it and clear the hash.
const code = codeFromPath(location.pathname);
const room = new RoomClient(code, location.hash);
if (location.hash) history.replaceState(null, '', location.pathname);
room.connect();
createRoot(document.getElementById('root')!).render(<App room={room} />);
