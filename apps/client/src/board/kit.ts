// The Kit of the Claytable Look: every Prop is a recipe of rounded clay parts.
// Local x follows a Prop's length, y is up, and the surface is y = 0.
// CONTENT.md says how to add a recipe.
export type Shape = 'block' | 'bean' | 'peak';
/** Place one part: shape, local centre, size (full sizes for blocks, radii for beans, radii and height for peaks), colour. */
export type Part = (shape: Shape, x: number, y: number, z: number, width: number, height: number, depth: number, color: string) => void;
type Recipe = (part: Part, size: number, tint: string) => void;

export const kit = {
  lighthouse(p, s) {
    p('bean', 0, 0.15 * s, 0, 0.91 * s, 0.3 * s, 0.82 * s, '#917d69');
    p('block', 0, 0.82 * s, 0, 0.8 * s, 1.4 * s, 0.8 * s, '#f8e8c8');
    p('block', 0, 1.35 * s, 0, 0.81 * s, 0.33 * s, 0.81 * s, '#bc5142');
    p('block', 0, 1.76 * s, 0, 0.54 * s, 0.53 * s, 0.54 * s, '#ffd37f');
    p('peak', 0, 2.0 * s, 0, 0.53 * s, 0.5 * s, 0.53 * s, '#b65040');
  },
  tree(p, h, tint) {
    p('block', 0, h * 0.24, 0, 0.26, h * 0.49, 0.27, '#966b46');
    p('bean', 0, h * 0.73, 0, h * 0.37, h * 0.56, h * 0.34, tint);
  },
  mountain(p, w, tint) {
    p('peak', 0, 0, 0, w, w * 1.47, w * 0.87, tint);
    p('peak', 0, w * 1.1, 0, w * 0.56, w * 0.44, w * 0.48, '#fff0dc');
  },
  cactus(p) {
    p('block', 0, 0.42, 0, 0.31, 0.9, 0.32, '#4c997b');
    p('bean', 0.19, 0.48, 0, 0.17, 0.13, 0.13, '#4c997b');
    p('bean', 0.29, 0.58, 0, 0.09, 0.19, 0.11, '#4c997b');
  },
  wheat(p, h) {
    for (let j = 0; j < 3; j++) p('bean', j * 0.22, 0.16, j * 0.07, 0.08, h * (0.22 + j * 0.06), 0.09, '#dbab4f');
  },
  station(p, s) {
    p('bean', 0, 0.1 * s, 0, 1.06 * s, 0.25 * s, 0.97 * s, '#dfa55c');
    p('block', -0.24 * s, 0.54 * s, 0, 0.95 * s, 0.94 * s, 0.8 * s, '#ffd48a');
    p('block', -0.24 * s, 1.04 * s, 0, 1.04 * s, 0.36 * s, 0.91 * s, '#cc6952');
    p('block', 0.38 * s, 0.71 * s, -0.26 * s, 0.63 * s, 1.36 * s, 0.61 * s, '#ffe3a5');
    p('bean', 0.38 * s, 1.41 * s, -0.26 * s, 0.38 * s, 0.41 * s, 0.38 * s, '#da6550');
    p('block', -0.24 * s, 0.34 * s, 0.4 * s, 0.26 * s, 0.52 * s, 0.09 * s, '#467e83');
  },
  /** A Wagon on a Slot. `length` is the Slot length. The parts coloured 'owner' and 'roof' take the owner's colour. */
  wagon(p, length) {
    const w = 0.56;
    p('block', 0, 0.5, 0, length * 0.9, 0.42, w * 0.92, 'owner');
    for (const end of [-1, 1]) {
      p('block', end * 0.22 * length, 0.56, w * 0.47, length * 0.2, 0.15, 0.04, '#93d9de');
      p('block', end * 0.22 * length, 0.56, -w * 0.47, length * 0.2, 0.15, 0.04, '#93d9de');
      for (const side of [-1, 1]) p('bean', end * 0.3 * length, 0.28, side * w * 0.42, 0.15, 0.15, 0.1, '#414956');
    }
    p('block', 0, 0.76, 0, length * 0.8, 0.17, w * 0.9, 'roof');
  },
} satisfies Record<string, Recipe>;

export type PropName = keyof typeof kit;

export function drawProp(name: PropName, part: Part, size: number, tint: string): void {
  const draw: Recipe = kit[name];
  draw(part, size, tint);
}
