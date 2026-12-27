// Colours of the Photo board, in the same light as the Photo. Pure.

/** From a colour number of the screen (0..255) to light (0..1), and back. */
const toLight = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const toScreen = (l: number) => 255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);

const LIGHT = Float32Array.from({ length: 256 }, (_, v) => toLight(v));
const STEPS = 4096;
const SCREEN = Uint8ClampedArray.from({ length: STEPS + 1 }, (_, i) => Math.round(toScreen(i / STEPS)));

export type Rgb = [number, number, number];

/** The light of a colour like '#8b5a2b'. */
export function lightOf(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [LIGHT[(n >> 16) & 255]!, LIGHT[(n >> 8) & 255]!, LIGHT[n & 255]!];
}

/** Goes from colour `a` to colour `b` as light does, not as paint does. */
export function mixColours(a: string, b: string, t: number): string {
  const [p, q] = [lightOf(a), lightOf(b)];
  return `#${p.map((v, i) => Math.round(toScreen(v + (q[i]! - v) * t)).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Paints the Wagons of trains.webp in one colour. The sheet has each Wagon
 * with a black coloured part and with a white one; in light, the Wagon in
 * colour C is `black + C * (white - black)`. All three are rows of RGBA pixels.
 */
export function colourWagon(black: Uint8ClampedArray, white: Uint8ClampedArray, colour: Rgb, out: Uint8ClampedArray): void {
  for (let i = 0; i < black.length; i += 4) {
    const alpha = black[i + 3]!;
    out[i + 3] = alpha;
    if (alpha === 0) continue;
    for (let c = 0; c < 3; c++) {
      const dark = LIGHT[black[i + c]!]!;
      const light = dark + colour[c]! * (LIGHT[white[i + c]!]! - dark);
      out[i + c] = SCREEN[Math.min(STEPS, Math.max(0, Math.round(light * STEPS)))]!;
    }
  }
}
