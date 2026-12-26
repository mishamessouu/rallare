// Clay confetti on one canvas. It draws until the last piece has fallen, then stops.
import { useEffect, useRef } from 'react';

export interface ConfettiProps {
  colors: string[];
  count: number;
  /** Where it starts, as a part of the screen (0 to 1). Several places share the pieces. */
  from: { x: number; y: number }[];
  /** How hard it is thrown. */
  power?: number;
}

export const calm = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Confetti({ colors, count, from, power = 1 }: ConfettiProps) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g || calm()) return;
    const w = (canvas.width = innerWidth);
    const h = (canvas.height = innerHeight);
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
      let alive = false;
      g.clearRect(0, 0, w, h);
      for (const p of pieces) {
        p.vx *= 1 - 1.5 * dt;
        p.vy = Math.min(p.vy * (1 - 0.9 * dt) + 620 * power * dt, p.fall);
        p.x += (p.vx + Math.sin(age * p.flip) * 26) * dt;
        p.y += p.vy * dt;
        if (p.y > h + 20) continue;
        alive = true;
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
      if (alive) frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, []); // One throw for each mount.
  return <canvas ref={ref} className="confetti" aria-hidden="true" />;
}
