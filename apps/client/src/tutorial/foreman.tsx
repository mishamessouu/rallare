// Rut, the foreman who teaches the game: a small clay face with a striped cap.
export type Mood = 'smile' | 'cheer' | 'oops';

const MOUTH: Record<Mood, string> = {
  smile: 'M39 66q9 8 18 0',
  cheer: 'M37 63q11 3 22 0q-2 13-11 13t-11-13z',
  oops: 'M42 69q6-5 12 0',
};

export function Foreman({ mood }: { mood: Mood }) {
  return (
    <svg className={`foreman ${mood}`} viewBox="0 0 96 96" aria-hidden="true">
      <defs>
        <clipPath id="foreman-round"><circle cx="48" cy="48" r="46" /></clipPath>
        <pattern id="foreman-stripes" width="8" height="8" patternUnits="userSpaceOnUse">
          <rect width="8" height="8" fill="#3f6f9c" /><rect width="3" height="8" fill="#dfeaf0" />
        </pattern>
      </defs>
      <circle cx="48" cy="52.5" r="46" fill="#b99168" opacity=".5" />
      <circle cx="48" cy="48" r="46" fill="#f3c869" />
      <g clipPath="url(#foreman-round)">
        <path d="M10 100q2-22 24-24h28q22 2 24 24z" fill="#2f7d73" />
        <path d="M33 74q15 13 30 0l3 7q-18 14-36 0z" fill="#c9482f" />
        <g className="head">
          <path d="M21 44q-5 24 9 32l36 0q14-8 9-32z" fill="#b5562b" />
          <ellipse cx="22" cy="55" rx="5" ry="7" fill="#eeb48c" /><ellipse cx="74" cy="55" rx="5" ry="7" fill="#eeb48c" />
          <path d="M24 42h48v14q0 25-24 25t-24-25z" fill="#f7c6a0" />
          <circle cx="31" cy="62" r="5" fill="#ee8f72" opacity=".6" /><circle cx="65" cy="62" r="5" fill="#ee8f72" opacity=".6" />
          <g className="eyes" fill="#3b2a20"><ellipse cx="38" cy="53" rx="3" ry="4" /><ellipse cx="58" cy="53" rx="3" ry="4" /></g>
          <ellipse cx="48" cy="59" rx="4.5" ry="3.6" fill="#ea9c78" />
          <path d={MOUTH[mood]} fill={mood === 'cheer' ? '#8c2f22' : 'none'} stroke="#8c3a26" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M21 38q-3-26 27-26t27 26z" fill="url(#foreman-stripes)" />
          <path d="M19 37q29-8 58 0l1 6q-30-7-60 0z" fill="#2c5276" />
          <path d="M20 43q28-8 56 0q-6 8-28 7t-28-7z" fill="#24435f" />
          <circle cx="48" cy="28" r="6.5" fill="#ffd838" stroke="#c99a1d" strokeWidth="1.5" />
          <path d="M44.5 30.5h7M46 26v4M50 26v4" stroke="#8a6410" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
}
