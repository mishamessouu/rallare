# Prototypes

Throwaway code we learn from. Nothing here is imported by the game, and
nothing here is tested. Copy ideas out of it; do not build on it in place.

## `claytable/`

The chosen Look (ADR-0004) on React Three Fiber (ADR-0006). It draws eight
Cities and fifteen Routes from `scene.json` on a wooden board, with clay
Wagons that drop into the Slots. `shot.png` shows it. `CONTENT.md` explains
how to add a Prop: a new one took 8 lines in 2 files.

It is the starting point for `apps/client`. It does not yet follow every
rule in ADR-0004: its Tracks are straight, so Slots differ in length.

To run it, copy the whole `prototypes/` folder to a scratch folder, so
`scene.json` stays next to `claytable/`. Both `src/board.ts` and
`src/main.tsx` import `../../scene.json`. In `prototypes/claytable/`,
install the packages it imports (`three`, `react`, `react-dom`,
`@react-three/fiber`, `vite`, `@vitejs/plugin-react`) and run `npx vite`.

The other five Looks and the Babylon.js and PlayCanvas engine builds stay
in Misha's local prototype folder. ADR-0004 and ADR-0006 record what we
learned from them.
