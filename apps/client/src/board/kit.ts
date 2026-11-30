// The Kit of the Claytable Look: every Prop is a recipe of sculpted clay parts.
// Local x follows a Prop's length, y is up, and the surface is y = 0.
// CONTENT.md says how to add a recipe.
export type Shape = 'block' | 'bean' | 'peak' | 'cyl' | 'cone' | 'gable' | 'boiler' | 'disc' | 'sail' | 'brace' | 'rock';
/** Place one part: shape, local centre, size (full sizes for blocks/cyl/cone/gable/boiler, radii for beans, radii and height for peaks), colour. */
export type Part = (shape: Shape, x: number, y: number, z: number, width: number, height: number, depth: number, color: string) => void;
type Recipe = (part: Part, size: number, tint: string) => void;

export const kit = {
  bridge(p,s,tint) {
    // Paired girders with stone abutments and open panels above the deck.
    for(const side of [-1,1]) {
      const z=side*0.39;
      p('block',0,0.41,z,s*1.12,0.08,0.08,tint);
      for(const bay of [-0.33,-0.11,0.11,0.33]) p('brace',bay*s,0.27,z,0.32*s,0.34,0.06,tint);
      for(const end of [-0.46,0,0.46]) p('block',end*s,0.23,z,0.09,0.36,0.08,tint);
      for(const end of [-0.48,0.48]) p('block',end*s,0.08,z,0.20,0.18,0.14,'#b5a48b');
    }
  },
  mesa(p,s,tint) {
    p('bean',0,0.15*s,0,0.82*s,0.32*s,0.58*s,'#cb8e5a');
    for(const [i,ink] of [tint,'#d99e69','#ad6647','#deb183'].entries()) {
      const width=(1.36-i*0.14)*s;
      p('rock',i*s*0.025,(0.28+i*0.16)*s,0,width,0.21*s,width*0.68,ink);
    }
  },
  tower(p,s) {
    for(let i=0;i<3;i++) {
      const w=(0.62-i*0.12)*s, y=(0.26+0.48*i)*s;
      p('block',0,y,0,w,0.52*s,w,'#a24e3d');
      p('block',0,y+0.19*s,0,w+0.04*s,0.065*s,w+0.04*s,'#dabf91');
      for(const side of [-1,1]) p('block',side*w/4,y,w/2,0.055*s,0.20*s,0.025*s,'#f3d996');
    }
  },
  pier(p,s) {
    for(const z of [-0.19,0.19]) {
      for(const x of [-0.72,0,0.72]) p('cyl',x*s,0.25*s,z*s,0.10*s,0.5*s,0.10*s,'#68513b');
    }
    for(let i=-4;i<=4;i++) p('block',i*0.19*s,0.47*s,0,0.18*s,0.10*s,0.5*s,'#bd956c');
  },
  barrier(p,s) {
    p('bean',0,-0.05*s,0,1.35*s,0.15*s,0.20*s,'#e1cc91');
    p('bean',0.25*s,0.045*s,0,0.58*s,0.075*s,0.12*s,'#b3b675');
  },
  scrub(p,s) {
    p('bean',0,0.12*s,0,0.24*s,0.15*s,0.22*s,'#99915f');
    p('bean',0.19*s,0.09*s,0.12*s,0.14*s,0.11*s,0.13*s,'#a7a26f');
  },
  warehouse(p,s,tint) {
    p('block',0,0.08*s,0.1*s,1.05*s,0.15*s,0.85*s,'#ad8459');
    p('block',0,0.33*s,0,0.84*s,0.49*s,0.50*s,tint);
    p('gable',0,0.65*s,0,0.91*s,0.24*s,0.58*s,'#507778');
    for(const x of [-0.27,0,0.27]) p('block',x*s,0.28*s,0.26*s,0.17*s,0.29*s,0.03*s,'#60483c');
  },
  lighthouse(p, s) {
    // Rocky islet base + tapered striped cylindrical tower + lantern gallery + conical cap
    p('bean', 0, 0.14 * s, 0, 0.96 * s, 0.28 * s, 0.88 * s, '#8a7a68');
    p('bean', 0.44 * s, 0.09 * s, 0.28 * s, 0.42 * s, 0.18 * s, 0.38 * s, '#776959');
    p('cyl', 0, 0.72 * s, 0, 0.62 * s, 1.12 * s, 0.62 * s, '#f9ebd0');
    p('cyl', 0, 0.62 * s, 0, 0.65 * s, 0.24 * s, 0.65 * s, '#c64c3d');
    p('cyl', 0, 1.12 * s, 0, 0.61 * s, 0.22 * s, 0.61 * s, '#c64c3d');
    p('cyl', 0, 1.38 * s, 0, 0.72 * s, 0.10 * s, 0.72 * s, '#464d56');
    p('cyl', 0, 1.62 * s, 0, 0.44 * s, 0.38 * s, 0.44 * s, '#ffe58c');
    p('cone', 0, 1.98 * s, 0, 0.56 * s, 0.38 * s, 0.56 * s, '#b84637');
  },

  boat(p, s, tint) {
    // Tiny sculpted wooden sailboat on the ocean
    for(const side of [-1,1]) p('bean',-0.44*s,0.015*s,side*0.19*s,0.47*s,0.015*s,0.034*s,'#badfd4');
    p('boiler', 0, 0.10 * s, 0, 0.95 * s, 0.22 * s, 0.42 * s, '#9f5d38');
    p('block', 0, 0.17 * s, 0, 0.74 * s, 0.08 * s, 0.34 * s, '#e5c79a');
    p('cyl', 0.02 * s, 0.62 * s, 0, 0.06 * s, 0.88 * s, 0.06 * s, '#6d4529');
    p('gable', 0.18 * s, 0.58 * s, 0, 0.46 * s, 0.64 * s, 0.08 * s, tint || '#fff7e6');
    p('gable', -0.18 * s, 0.48 * s, 0, 0.28 * s, 0.44 * s, 0.07 * s, '#f6dfb8');
  },

  barn(p, s) {
    // Classic red Midwest barn with pitched roof + cream cylindrical silo
    p('block', -0.16 * s, 0.30 * s, 0, 0.72 * s, 0.58 * s, 0.62 * s, '#bc4637');
    p('gable', -0.16 * s, 0.74 * s, 0, 0.82 * s, 0.34 * s, 0.72 * s, '#5b3c31');
    p('block', -0.16 * s, 0.22 * s, 0.32 * s, 0.26 * s, 0.34 * s, 0.05 * s, '#f6e7c8');
    p('cyl', 0.40 * s, 0.44 * s, -0.12 * s, 0.34 * s, 0.88 * s, 0.34 * s, '#efe0be');
    p('bean', 0.40 * s, 0.89 * s, -0.12 * s, 0.18 * s, 0.15 * s, 0.18 * s, '#c95c48');
  },

  tree(p, h, tint) {
    // Lush multi-puff broadleaf clay tree
    p('cyl', 0, h * 0.22, 0, 0.20, h * 0.46, 0.20, '#8d5f3c');
    p('bean', 0, h * 0.74, 0, h * 0.36, h * 0.38, h * 0.34, tint);
    p('bean', h * 0.19, h * 0.60, h * 0.11, h * 0.24, h * 0.25, h * 0.24, tint);
    p('bean', -h * 0.17, h * 0.62, -h * 0.09, h * 0.23, h * 0.24, h * 0.23, tint);
  },

  pine(p, h, tint) {
    // Three-tiered alpine evergreen pine
    p('cyl', 0, h * 0.18, 0, 0.18, h * 0.36, 0.18, '#7a5133');
    p('cone', 0, h * 0.44, 0, h * 0.68, h * 0.44, h * 0.68, tint);
    p('cone', 0, h * 0.68, 0, h * 0.54, h * 0.40, h * 0.54, tint);
    p('cone', 0, h * 0.90, 0, h * 0.36, h * 0.34, h * 0.36, tint);
  },

  palm(p, h) {
    // Coastal tropical palm with arched crown
    p('cyl', 0, h * 0.36, 0, 0.16, h * 0.74, 0.16, '#9f754a');
    p('bean', h * 0.22, h * 0.74, 0, h * 0.28, h * 0.09, h * 0.12, '#4c9a58');
    p('bean', -h * 0.22, h * 0.73, 0, h * 0.28, h * 0.09, h * 0.12, '#59aa5f');
    p('bean', 0, h * 0.75, h * 0.22, h * 0.12, h * 0.09, h * 0.28, '#458e52');
    p('bean', 0, h * 0.75, -h * 0.22, h * 0.12, h * 0.09, h * 0.28, '#55a25b');
  },

  mountain(p, w, tint) {
    // Clustered alpine ridge: main snow-capped peak + secondary shoulder peak
    p('peak', 0, -w*0.14, 0, w*0.90, w*1.65, w*0.83, tint);
    p('peak', w*0.52, -w*0.14, w*0.25, w*0.64, w*1.08, w*0.54, tint);
  },

  cactus(p, s) {
    const h = s;
    p('cyl', 0, 0.38 * h, 0, 0.24 * h, 0.76 * h, 0.24 * h, '#469473');
    p('bean', 0, 0.76 * h, 0, 0.12 * h, 0.12 * h, 0.12 * h, '#469473');
    p('cyl', 0.22 * h, 0.52 * h, 0, 0.13 * h, 0.28 * h, 0.13 * h, '#4ca17c');
    p('bean', 0.14 * h, 0.40 * h, 0, 0.13 * h, 0.08 * h, 0.09 * h, '#4ca17c');
    p('cyl', -0.20 * h, 0.44 * h, 0, 0.12 * h, 0.24 * h, 0.12 * h, '#3d8667');
    p('bean', -0.13 * h, 0.34 * h, 0, 0.12 * h, 0.08 * h, 0.09 * h, '#3d8667');
  },

  wheat(p, h) {
    for (let j = 0; j < 3; j++) p('bean', j * 0.21, 0.15, j * 0.07, 0.08, h * (0.22 + j * 0.06), 0.09, '#dfae4b');
  },

  windmill(p,s) {
    p('cone',0,0.58*s,0,0.45*s,1.16*s,0.45*s,'#b29772');
    p('sail',0,1.12*s,0.12*s,0.52*s,0.52*s,0.06*s,'#eee0ae');
    p('disc',0,1.12*s,0.17*s,0.14*s,0.14*s,0.09*s,'#946440');
  },

  adobe(p,s,tint) {
    p('block',0,0.21*s,0,0.74*s,0.42*s,0.56*s,tint);
    p('block',0,0.44*s,0,0.78*s,0.10*s,0.58*s,'#d39061');
    p('block',-0.14*s,0.55*s,-0.05*s,0.40*s,0.20*s,0.38*s,'#e1b385');
    p('block',0.10*s,0.13*s,0.28*s,0.14*s,0.25*s,0.04*s,'#548386');
  },

  house(p,s,tint) {
    p('block',0,0.23*s,0,0.58*s,0.46*s,0.48*s,tint);
    p('gable',0,0.56*s,0,0.65*s,0.25*s,0.54*s,'#475758');
    p('block',0.17*s,0.67*s,-0.05*s,0.09*s,0.26*s,0.10*s,'#985a42');
    for(const x of [-0.15,0.15]) p('block',x*s,0.27*s,0.24*s,0.10*s,0.15*s,0.03*s,'#ffe9a8');
  },

  station(p, s) {
    // Storybook clay train station: sandstone platform, warm stucco hall, pitched terracotta roof, clock tower
    p('cyl', 0, 0.09 * s, 0, 1.98 * s, 0.18 * s, 1.78 * s, '#d8aa6c');
    p('cyl', 0, 0.19 * s, 0, 1.76 * s, 0.08 * s, 1.58 * s, '#efd29d');
    p('boiler',-0.08*s,0.40*s,-0.52*s,1.08*s,0.52*s,0.48*s,'#759a9a');
    // Main depot hall
    p('block', -0.22 * s, 0.54 * s, 0.04 * s, 0.98 * s, 0.72 * s, 0.78 * s, '#ffe1a1');
    p('gable', -0.22 * s, 1.07 * s, 0.04 * s, 1.12 * s, 0.42 * s, 0.94 * s, '#c85a44');
    // Glowing arched doorway & warm front windows
    p('block', -0.22 * s, 0.38 * s, 0.44 * s, 0.26 * s, 0.42 * s, 0.07 * s, '#427078');
    p('block', -0.52 * s, 0.54 * s, 0.44 * s, 0.16 * s, 0.22 * s, 0.06 * s, '#fff3bf');
    p('block', 0.08 * s, 0.54 * s, 0.44 * s, 0.16 * s, 0.22 * s, 0.06 * s, '#fff3bf');
    // Clock tower + white clock face + spire cupola
    p('block', 0.42 * s, 0.76 * s, -0.22 * s, 0.56 * s, 1.24 * s, 0.56 * s, '#ffebb8');
    p('disc', 0.42 * s, 1.12 * s, 0.07 * s, 0.29 * s, 0.29 * s, 0.05 * s, '#fffdf5');
    p('cone', 0.42 * s, 1.62 * s, -0.22 * s, 0.64 * s, 0.52 * s, 0.64 * s, '#cc5742');
  },

  /** Lead Steam Locomotive on Slot 0 of every claimed Route. */
  loco(p, length) {
    const w = 0.56;
    // Cast-iron underframe & brass couplers
    p('block', 0, 0.32, 0, length * 0.94, 0.14, w * 0.86, 'owner');
    p('cone', length * 0.47, 0.31, 0, 0.24, 0.20, w * 0.76, '#4c5360');
    // Cylindrical clay boiler in owner colour + brass steam dome + black smokestack + glowing headlamp
    p('boiler', length * 0.10, 0.56, 0, length * 0.62, 0.38, w * 0.78, 'owner');
    p('cyl', length * 0.28, 0.82, 0, 0.18, 0.30, 0.18, '#2d3138');
    p('cyl', length * 0.28, 0.96, 0, 0.24, 0.08, 0.24, '#3d434e');
    p('bean', length * 0.04, 0.78, 0, 0.11, 0.12, 0.11, '#e6bd60');
    p('cyl', length * 0.42, 0.56, 0, 0.14, 0.14, 0.14, '#fff2b0');
    p('bean',length*0.26,1.08,0,0.08,0.10,0.08,'#f1e7ce');
    p('bean',length*0.15,1.22,0,0.12,0.09,0.10,'#fff8e6');
    // Rear engineer cab with glowing windows + overhang roof
    p('block', -length * 0.27, 0.60, 0, length * 0.36, 0.48, w * 0.94, 'owner');
    p('block', -length * 0.27, 0.66, w * 0.48, length * 0.22, 0.19, 0.04, '#fff1b8');
    p('block', -length * 0.27, 0.66, -w * 0.48, length * 0.22, 0.19, 0.04, '#fff1b8');
    p('block', -length * 0.27, 0.89, 0, length * 0.42, 0.13, w * 1.04, 'roof');
    // 6 dark iron wheels
    for (const wx of [-0.30, 0.02, 0.28]) {
      for (const side of [-1, 1]) {
        p('disc', wx*length,0.25,side*w*0.45,0.29,0.29,0.10,'#33383b');
        p('sail', wx*length,0.25,side*w*0.56,0.11,0.11,0.025,'#b29568');
      }
    }
  },

  /** Sculpted Passenger Coach on Slots 1..N of every claimed Route. */
  wagon(p, length) {
    const w = 0.56;
    // Dark steel chassis + couplers
    p('block', 0, 0.31, 0, length * 0.96, 0.12, w * 0.84, 'owner');
    // Sculpted passenger car body + warm gold waist stripe
    p('block', 0, 0.54, 0, length * 0.88, 0.40, w * 0.92, 'owner');
    p('block', 0, 0.44, 0, length * 0.90, 0.06, w * 0.94, '#f1cf84');
    // Three warm glowing passenger windows on each side
    for (const wx of [-0.26, 0, 0.26]) {
      p('block', wx * length, 0.59, w * 0.47, length * 0.17, 0.16, 0.04, '#fff1b8');
      p('block', wx * length, 0.59, -w * 0.47, length * 0.17, 0.16, 0.04, '#fff1b8');
    }
    // Overhang clerestory roof
    p('block', 0, 0.78, 0, length * 0.86, 0.14, w * 0.98, 'roof');
    p('block', 0, 0.86, 0, length * 0.64, 0.08, w * 0.60, 'roof');
    // Wheels
    for (const end of [-1, 1]) {
      for (const side of [-1, 1]) {
        p('bean', end * 0.29 * length, 0.25, side * w * 0.44, 0.14, 0.14, 0.09, '#313742');
      }
    }
  },
} satisfies Record<string, Recipe>;

export type PropName = keyof typeof kit;

export function drawProp(name: PropName, part: Part, size: number, tint: string): void {
  const draw: Recipe = kit[name];
  draw(part, size, tint);
}
