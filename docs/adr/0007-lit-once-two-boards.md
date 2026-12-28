# The Board is lit once in Blender, and shown by one of two boards

An old laptop without a graphics card drew the 3D Board at 0.2 frames per
second, and a new Chrome gives such a computer no WebGL at all. So everything
that stands still is lit once, in Blender: soft shadows, bounced light and the
places of the Props are pictures and numbers in the repo. That looks better
than live light and costs almost nothing to show. Two boards show it, behind
the one interface `Stage.tsx`:

- The **3D board** (three.js, ADR-0006) wears the baked pictures. It has no
  shadow map and no post effects.
- The **Photo board** draws trains and lights on one Photo with Canvas 2D. It
  loads no three.js, and draws nothing while nothing moves.

`how-to-draw.ts` picks the Photo board when the browser has no WebGL or draws
it on the processor, and when the 3D board fails or proves too slow. A person
can switch in the menu. We could have made only the 3D board lighter, but it
stayed too slow without a graphics card, and useless without WebGL.

## Consequences

- Every new effect on the Board is written twice, once for each board.
- A change of the ground, a Prop that stands still, or the Map needs a new
  bake: Blender and about five minutes on a graphics card (`art/README.md`).
- The Photo board moves and zooms but cannot turn.
