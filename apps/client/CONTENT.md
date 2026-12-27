# Dress the Claytable Board

Props, Terrain regions, and landmarks are data. A new one needs no change
to the Board's code (docs/pillars.md, pillar 7).

## Add a Prop

1. Make the model with Blender (`art/README.md`). The packed file goes to
   `public/models/<name>.glb`. A part named `tint` gets its colour from the
   Board; a part named `clay` keeps its own.
2. Use its name in `src/board/content.ts`: in `growth` (what grows in a kind
   of Terrain region), `landmarks`, `boats`, `clouds`, or `tableProps`.

The Board loads every model that the data names, once. It draws a model with
many copies with one draw call, and bakes the rest into one mesh. When a file
is missing, the Board leaves that Prop out.

## Add a landmark

Add a row to `landmarks` in `src/board/content.ts`: the model, the City id
from the Map, and the x and z offset from the Station (x east, z south). On
land it moves to the nearest place that is free of Tracks. With `sea: true`
it stands in the sea, exactly there. `tall` is its height, so it never hides
a Track behind it.

## Add a Terrain region

1. Add a record to `regions` in `src/board/land.json`: a name, a kind, and a
   polygon of longitude-latitude pairs inside the land outline.
2. Use a kind that `growth` in `src/board/content.ts` knows, or add one: how
   many tries the scatter makes, and the plants with their share, sizes,
   radius, height and tints.
3. The ground colours are soft blots in `PAINTED` in `bake/relief.ts`.
4. Bake the Board again: the ground, the light and the places of the Props are
   pictures and numbers that the game only shows. `art/README.md` says how.

The scatter is seeded, so every Player sees the same board. It keeps Props off
Slots, Stations, rivers and the coast, so a small region may get few of them.

## Cities and Routes

Cities and Routes come from the Map (`packages/maps/us.json`), not from
here. The Board lays a Track for every Route with Slots of one length
(`src/board/tracks.ts`). `test/land.test.ts` fails if a City of the Map is
outside the land outline.

## Where things are

| File in `src/board/` | What |
|------|------|
| `Stage.tsx` | The only file a screen imports. It shows the 3D board or the Photo board |
| `stage-3d.tsx` | The canvas of the 3D board |
| `Board.tsx` | Joins everything: pointer, labels, camera, frames |
| `world.ts`, `sea.ts` | What stands still, and the sea |
| `materials.ts` | The clay, the baked pictures and the cloud shadows |
| `baked.ts` | What the bake wrote down: where every Prop stands |
| `railway.ts`, `tracks.ts` | Tracks, Colour symbols, glows, trains and the Claim animation |
| `life.ts` | Smoke, boats, windmills, and the train of a finished Destination ticket |
| `beacons.ts` | Ticket flags and the light on the two Cities of a ticket |
| `camera.ts`, `views.ts` | The five views and the flight on the front page |

## Check the result

    GPU=1 node apps/client/test/shot.mjs /tmp/x.png "seed=7&turns=60&pace=0"

draws the real table on a local Game and saves a picture. Look at the start
(`turns=0`), the middle, the end (`turns=999`), and all five views (keys 1-5).
