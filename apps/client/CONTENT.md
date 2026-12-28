# Dress the Claytable Board

Props, Terrain regions, and landmarks are data. A new one needs no change
to the Board's code (docs/pillars.md, pillar 7), but it needs a bake: the
game only shows the places and the light that Blender wrote down (ADR-0007).

## Bake

After a change of a model, `src/board/content.ts`, `src/board/land.json`, the
ground or the Map, bake the Board again as `art/README.md` says ("The baked
Board"). Without it you see no change, or a Prop without its shadow. Commit the
new files in `public/board/` and `src/board/baked.json`.

## Add a Prop

1. Make the model with Blender (`art/README.md`). The packed file goes to
   `public/models/<name>.glb`. A part named `tint` gets its colour from the
   Board; a part named `clay` keeps its own.
2. Use its name in `src/board/content.ts`: in `growth` (what grows in a kind
   of Terrain region), `landmarks`, `cityStyle`, or `tableProps`.
3. Bake.

`boats` takes only the sailboat and the whale. Another thing that moves needs
code in both boards: `life.ts` and `photo-life.ts`.

## Add a landmark

Add a row to `landmarks` in `src/board/content.ts`: the model, the City id
from the Map, and the x and z offset from the Station (x east, z south). On
land it moves to the nearest place that is free of Tracks. With `sea: true`
it stands in the sea, exactly there. `tall` is its height, so it never hides
a Track behind it. Then bake.

## Add a Terrain region

1. Add a record to `regions` in `src/board/land.json`: a name, a kind, and a
   polygon of longitude-latitude pairs inside the land outline.
2. Use a kind that `growth` in `src/board/content.ts` knows, or add one: how
   many tries the scatter makes, and the plants with their share, sizes,
   radius, height and tints.
3. The ground colours are soft blots in `PAINTED` in `bake/relief.ts`.
4. Bake.

The scatter is seeded, so every Player sees the same board. It keeps Props off
Slots, Stations, rivers and the coast, so a small region may get few of them.
A new row in `growth` moves other Props too.

## Cities and Routes

Cities and Routes come from the Map (`packages/maps/us.json`), not from
here. The Board lays a Track for every Route with Slots of one length
(`src/board/tracks.ts`). `test/land.test.ts` fails if a City of the Map is
outside the land outline.

## Where things are

| File in `src/board/` | What |
|------|------|
| `Stage.tsx` | The only file a screen imports. It shows the 3D board or the Photo board |
| `how-to-draw.ts` | Which of the two boards this computer shows |

Both boards:

| File | What |
|------|------|
| `content.ts`, `land.json` | The data: Props, landmarks, sizes, colours, the shape of the land |
| `baked.ts` | What the bake wrote down: where every Prop stands, and where each sprite is |
| `layout.ts`, `tracks.ts`, `berths.ts` | Where the Tracks, the Stations and the Wagons are, and how a Wagon drops |
| `journey.ts` | The way of the train of a finished Destination ticket |
| `symbols.ts`, `labels.ts` | The Colour symbols, and the places of the City names |
| `views.ts` | The views (keys 1-5) |

The 3D board:

| File | What |
|------|------|
| `stage-3d.tsx` | The canvas |
| `Board.tsx` | Joins everything: pointer, labels, camera, frames |
| `world.ts`, `sea.ts` | What stands still, and the sea |
| `materials.ts`, `models.ts` | The clay, the baked pictures and the models |
| `railway.ts` | Tracks, glows, trains and the Claim animation |
| `life.ts` | Smoke, boats, clouds and the Journey |
| `beacons.ts` | Ticket flags and the light on the two Cities of a ticket |
| `camera.ts` | The camera for each view, and the flight on the front page |

The Photo board:

| File | What |
|------|------|
| `photo-board.tsx` | Joins everything: pointer, labels, view, frames |
| `photo-camera.ts` | The camera that took the Photo. The bake uses it too |
| `photo-view.ts` | Which part of the Photo is on screen, move and zoom |
| `photo-files.ts`, `photo-colour.ts` | The pictures, and the Wagons in the Seat colours |
| `photo-paint.ts` | What stands still between two Actions: Photo, trains, symbols, glows |
| `photo-tiles.ts` | That still picture as small tiles that slide, and which of them to paint again |
| `photo-life.ts` | What moves: Claim animation, Journey, smoke, boats, clouds |

## Check the result

    GPU=1 node apps/client/test/shot.mjs /tmp/x.png "seed=7&turns=60&pace=0"

draws the real table on a local Game and saves a picture. Add `&board=photo` to
see the Photo board. Look at the start (`turns=0`), the middle, the end
(`turns=999`), and every view (keys 1-5; the Photo board has no Top view).
