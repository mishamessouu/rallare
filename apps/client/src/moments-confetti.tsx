// Clay confetti on one canvas. It draws until the last piece has fallen, then
// stops. The canvas is only as big as the place where pieces are: without a
// graphics card every pixel of it is blended with the table in every frame.
import { useEffect, useRef } from 'react';

export interface ConfettiProps {
  colors: string[];
  count: number;
  /** Where it starts, as a part of the screen (0 to 1). Several places share the pieces. */
  from: { x: number; y: number }[];
  /** How hard it is thrown. */
  power?: number;
}

/** The canvas grows and shrinks in steps of this many pixels, so it seldom gets a new size: that costs more than a frame. */
const STEP = 192;
/** Half of the biggest piece, turned the longest way. */
const REACH = 12;

export const calm = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Confetti({ colors, count, from, power = 1 }: ConfettiProps) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g || calm()) return;
    const [w, h] = [innerWidth, innerHeight];
    let [left, top] = [0, 0];
    const pieces = Array.from({ length: count }, (_, i) => {
      const start = from[i % from.length]!;
      // Throw towards the middle of the screen, or all around from the middle.
      const lean = (0.5 - start.x) * 1.5;
      const angle = -Math.PI / 2 + lean + (Math.random() - 0.5) * (2.6 - Math.abs(lean));
      const speed = (0.45 + Math.random() * 0.75) * power * Math.min(h, 1100) * 1.15;
      return {
        x: start.x * w, y: start.y * h,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        size: 8 + Math.random() * 9, round: i % 4 === 0, color: colors[i % colors.length]!,
        turn: Math.random() * 6, spin: (Math.random() - 0.5) * 9, flip: 3 + Math.random() * 6, fall: 130 + Math.random() * 130,
      };
    });
    let last = performance.now();
    const born = last;
    let frame = requestAnimationFrame(function draw(now) {
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;
      const age = (now - born) / 1000;
      let [l, t, r, b] = [w, h, 0, 0];
      for (const p of pieces) {
        p.vx *= 1 - 1.5 * dt;
        p.vy = Math.min(p.vy * (1 - 0.9 * dt) + 620 * power * dt, p.fall);
        p.x += (p.vx + Math.sin(age * p.flip) * 26) * dt;
        p.y += p.vy * dt;
        if (p.y > h + 20) continue;
        [l, t, r, b] = [Math.min(l, p.x), Math.min(t, p.y), Math.max(r, p.x), Math.max(b, p.y)];
      }
      // Every piece has fallen.
      if (l > r) { canvas.width = canvas.height = 0; return; }
      const down = (n: number) => Math.max(0, Math.floor((n - REACH) / STEP) * STEP);
      const up = (n: number, most: number) => Math.min(most, Math.ceil((n + REACH) / STEP) * STEP);
      [left, top] = [down(l), down(t)];
      const [wide, tall] = [Math.max(0, up(r, w) - left), Math.max(0, up(b, h) - top)];
      if (canvas.width !== wide || canvas.height !== tall) [canvas.width, canvas.height] = [wide, tall];
      else g.clearRect(0, 0, wide, tall);
      canvas.style.transform = `translate(${left}px, ${top}px)`;
      g.translate(-left, -top);
      for (const p of pieces) {
        if (p.y > h + 20) continue;
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.turn + p.spin * age);
        g.scale(1, p.round ? 1 : Math.cos(age * p.flip));
        g.fillStyle = p.color;
        g.beginPath();
        if (p.round) g.arc(0, 0, p.size * 0.42, 0, 7);
        else g.roundRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64, 2);
        g.fill();
        g.restore();
      }
      g.translate(left, top);
      frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, []); // One throw for each mount.
  return <canvas ref={ref} className="confetti" aria-hidden="true" />;
}
