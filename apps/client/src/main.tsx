import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { Seat } from './seat.js';
import './style.css';

// The Seat link names the Seat: board?seat=<token>, the same as the 2D page's play?seat=<token>.
const seat = new Seat(new URLSearchParams(location.search).get('seat') ?? '');
seat.connect();
createRoot(document.getElementById('root')!).render(<App seat={seat} />);
