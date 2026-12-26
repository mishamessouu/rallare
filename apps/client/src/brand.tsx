// The game's name and its little train, drawn as clay in SVG: small, sharp at
// every size, and there before the 3D Board has loaded.

/** One letter: its strokes, and a small tilt, as if placed by hand. */
const LETTERS: { d: string; tilt: number; x: number }[] = [
  { d: 'M12 90V50M12 71Q13 49 35 49', tilt: -1.5, x: 22 },
  { d: 'M58 69.5a21 21 0 1 0 42 0a21 21 0 1 0-42 0M100 50V90', tilt: 1, x: 80 },
  { d: 'M201 69.5a21 21 0 1 0 42 0a21 21 0 1 0-42 0M243 50V90', tilt: -1, x: 222 },
  { d: 'M273 90V50M273 71Q274 49 296 49', tilt: 1.5, x: 283 },
];
const RING_E = 'M318 69.5a21 21 0 1 0 42 0a21 21 0 1 0-42 0';
/** The two l's are the rails of a Track. */
const RAILS = 'M134 14V90M167 14V90';
const SLEEPERS = 'M121 29H180M121 53H180M121 77H180';

export function Wordmark({ className = '' }: { className?: string }) {
  const word = (
    <>
      <g strokeWidth="17.5">{LETTERS.map((l) => <path key={l.x} d={l.d} transform={`rotate(${l.tilt} ${l.x} 90)`} />)}</g>
      <g mask="url(#mark-e)"><path d={RING_E} strokeWidth="17.5" /><path d="M322 70.5H356" strokeWidth="8.5" /></g>
      <path d={RAILS} strokeWidth="16" />
    </>
  );
  return (
    <svg className={`wordmark ${className}`} viewBox="0 0 372 110" fill="none" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="rallare">
      <mask id="mark-e" maskUnits="userSpaceOnUse" x="300" y="30" width="80" height="75">
        <path d="M300 30h80v75h-80z" fill="#fff" />
        <path d="M344 78.6H376" stroke="#000" strokeWidth="7.6" strokeLinecap="butt" />
      </mask>
      <g transform="translate(0 7)" stroke="var(--mark-shade, #4b2a1c)">
        <path d={SLEEPERS} strokeWidth="12" />
        {word}
      </g>
      <path d={SLEEPERS} strokeWidth="12" stroke="#cf5238" />
      <path d={SLEEPERS} strokeWidth="3" stroke="#f08a6c" transform="translate(0 -3)" />
      <g stroke="var(--mark, #fff0cf)">{word}</g>
      {/* The light from above: one soft edge along the top of each round stroke. */}
      <path d="M27 45Q30 44 35 44M66 50a21 21 0 0 1 26 0M209 50a21 21 0 0 1 26 0M288 45Q291 44 296 44M326 50a21 21 0 0 1 26 0" stroke="#fff" strokeWidth="3.2" opacity="0.9" />
    </svg>
  );
}

/** A clay train in a Seat's colour. `ghost` is the empty place of an open Seat. */
export function TrainIcon({ color, ghost = false, className = '' }: { color: string; ghost?: boolean; className?: string }) {
  if (ghost) {
    return (
      <svg className={`train-icon ghost ${className}`} viewBox="0 0 128 92" aria-hidden="true">
        <Rail />
        <path d="M14 66V22q0-6 6-6h24q6 0 6 6v12h26V18h12v16q16 2 16 18v14z" fill="#8a64401f" stroke="#a98658" strokeWidth="2.5" strokeDasharray="6 6" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg className={`train-icon ${className}`} viewBox="0 0 128 92" aria-hidden="true">
      <Rail />
      <g className="train-steam" fill="#fffaf0">
        <circle cx="82" cy="8" r="6" /><circle cx="70" cy="5" r="4.5" /><circle cx="60" cy="6" r="3" />
      </g>
      <path d="M104 62l15 14H98z" fill="#4a3a30" />
      <rect x="11" y="58" width="96" height="11" rx="5" fill="#4a3a30" />
      {/* boiler */}
      <rect x="42" y="31" width="64" height="32" rx="13" fill={color} />
      <path d="M46 52h58q-2 11-13 11H42z" fill="#000" opacity="0.16" />
      <rect x="52" y="35" width="44" height="5" rx="2.5" fill="#fff" opacity="0.42" />
      <rect x="68" y="31" width="5" height="32" fill="#f3c969" />
      {/* chimney and dome */}
      <path d="M80 33l-2-14h15l-2 14z" fill={color} />
      <path d="M86 33l1-14h6l-2 14z" fill="#000" opacity="0.18" />
      <rect x="75" y="12" width="21" height="8" rx="4" fill="#4a3a30" />
      <path d="M54 33q0-9 7-9t7 9z" fill="#f3c969" />
      {/* cab */}
      <rect x="15" y="19" width="33" height="44" rx="5" fill={color} />
      <rect x="15" y="50" width="33" height="13" rx="5" fill="#000" opacity="0.16" />
      <rect x="21" y="27" width="20" height="16" rx="4" fill="#fff1cf" />
      <path d="M21 39l12-12h6l-16 16q-2-1-2-4z" fill="#fff" opacity="0.75" />
      <rect x="9" y="12" width="45" height="10" rx="5" fill="#4a3a30" />
      <rect x="14" y="14" width="32" height="2.6" rx="1.3" fill="#fff" opacity="0.25" />
      <circle cx="106" cy="42" r="6" fill="#ffe08a" stroke="#4a3a30" strokeWidth="3" />
      <Wheel x={29} r={12} /><Wheel x={56} r={12} /><Wheel x={80} r={8.5} /><Wheel x={98} r={8.5} />
      <path d="M29 72H56" stroke="#f3c969" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

function Rail() {
  return (
    <g strokeLinecap="round">
      <path d="M14 88h1M34 88h1M54 88h1M74 88h1M94 88h1M114 88h1" stroke="#a9713f" strokeWidth="7" />
      <path d="M3 83H125" stroke="#7d7a74" strokeWidth="4" />
      <path d="M3 82H125" stroke="#d9d4c8" strokeWidth="1.4" />
    </g>
  );
}

function Wheel({ x, r }: { x: number; r: number }) {
  const y = 81 - r;
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill="#3c302a" />
      <circle cx={x} cy={y} r={r * 0.6} fill="#f6e4bd" />
      <circle cx={x} cy={y} r={r * 0.24} fill="#3c302a" />
    </g>
  );
}
