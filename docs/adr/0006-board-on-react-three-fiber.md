# The Board runs on React Three Fiber

> Changed by ADR-0007: this is now only the 3D board, its light is baked, and it
> has no post effects. The Photo board does not use three.js.

The Board uses three.js through React Three Fiber, with React for the screens
around the 3D table (lobby, hand, tickets, scores). We built the same
diorama Look on three engines with the same model and the same written spec:

| Engine | Download (gzip) | Engine share | Notes from the build |
|--------|-----------------|--------------|----------------------|
| React Three Fiber | 439 kB | not measured | Needs add-ons for post effects; largest ecosystem |
| Babylon.js 9.38 | 400 kB loaded | about 97% | Shadows, particles, camera limits built in; hidden side-effect imports fail only at run time |
| PlayCanvas 2.24 | 569 kB | about 98% | Good post effects and camera script; largest download |

All three passed the same headless check and looked alike. The size gap is
small. Three things decided it:

- The chosen Look, Claytable, is already built on React Three Fiber
  (`prototypes/claytable/`). The other engines would mean a rewrite.
- The Board is mostly screens, not 3D: hand, tickets, lobby, scores. React
  draws both in one component tree, with one way to hold state.
- three.js and React have the most public code and docs. Our coding agents
  make fewer mistakes in them, which matters most for a team that builds
  with agents.

Babylon.js was a close second. Its built-in tools save code, but its hidden
imports and left-handed default caused errors that showed only at run time.
Changing engines later means rewriting the Board, so this is hard to reverse.

## Consequences

- React state never changes once per frame. Animation goes through
  `useFrame` and refs, so React does not re-render 60 times a second.
- Many copies of one Prop use instancing, so draw calls stay low.
- Post effects come from the `postprocessing` library, only where the Look
  needs them.
- Frame rate on real integrated graphics is not measured yet. All three
  prototypes ran only in headless software WebGL. The first Board milestone
  measures it on the reference laptop (`docs/pillars.md`, pillar 4).
