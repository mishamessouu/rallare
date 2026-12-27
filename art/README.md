# The clay models

Every 3D model of the Board is made by a Python script in this folder, with
Blender. No outside art (ADR-0003). `clay.py` has the shared helpers; read its
first lines before you write a model.

Make the models (Blender 5.3 or later, no window needed):

    blender -b --factory-startup -P art/trains.py -- --preview /tmp/preview loco
    node art/pack.mjs loco

The first command makes two models and a picture of each (neither is committed):

- `art/out/loco.glb`, the **detailed** one, for pictures made in Blender: the
  Photo, the cards.
- `art/out/light/loco.glb`, the **light** one, for the 3D Board.

The second packs the light one into the file the Board loads,
`apps/client/public/models/loco.glb` (committed). Leave the names out to make
all of them. Add `--light` after `--` to make only the light ones.

## The light models

The same function builds both. While `clay.LIGHT` is true the shapes have no
bevels and fewer sides, and a model with many copies may take a simpler road
(`if clay.LIGHT:`). Then `light.py`

- takes away every triangle that no camera on the Board can see: undersides,
  what is inside something else, and the backs of the models in `FACE_SOUTH`.
  So do not turn one of those round, and do not look at a light model from below;
- bakes soft, warm shade from corners and from the ground into the vertex
  colours, so a cheap material without shadows still looks like clay. In `tint`
  the white gets a little grey there, and the Player colour goes on top.

All copies on the Board together are about 95,000 triangles with all 135 Wagons
of three Players down, and 59,000 without Wagons. Before you add a model with
many copies, count.

## The baked Board

Everything on the Board that stands still is lit once, in Blender. After you
change a model, `content.ts`, the Map or the ground, bake it again (it needs
`art/out/*.glb`, so make all models first):

    node apps/client/bake/export.mjs
    blender -b --factory-startup -P art/board.py

The first command writes what stands where to `art/out/board/` (not
committed). The second writes `apps/client/public/board/` and
`apps/client/src/board/baked.json` (committed). It takes about five minutes on a
graphics card. For a quick look: `-- --samples 16 photo`, or any other step: `photo`, `table`, `ground`,
`tabletop`, `glb`, `trains`, `extras`. Run one bake at a time.
The committed pictures have `--samples 220` for `photo table tabletop`, 128 for `ground glb`
and 64 for the sprites.

| File | What |
|------|------|
| `photo.webp`, `photo-small.webp`, `table.webp` | The Board and the Table through the camera of `photo-camera.ts` |
| `ground.webp`, `tabletop.webp` | The ground and the Table from straight above, with the shadows of the things that stand on them |
| `ground.glb` | `land` and `sea` wear `ground.webp`. `sides` (cliffs and tray) has its light in its points |
| `trains.webp`, `extras.webp` | Sprites for the Photo. `baked.ts` tells how to read them |

The pictures are finished: show them without light and without tone mapping.
Bright light bends softly towards white (`look` in `board.py`), nothing else
changes the clay colours.

## Rules for a model

- One unit is about one degree of longitude. A Slot is 1.1 long and 0.5 wide.
- +X is forward, +Z is up, the ground is z = 0, the origin is the middle of
  the base.
- Two parts at most: `clay` keeps its colours, `tint` is coloured by the Board.
- The camera looks down from the south at 35 to 60 degrees, from far away. A
  model is 30 to 120 pixels on screen. Make big, simple, chunky shapes with
  round edges and strong colour contrast. Small details disappear.
- Clay, not plastic: thick roofs, soft bevels, slightly uneven placing.
- The packed file: about 12 kB at most, and smaller for a Prop with many
  copies. All models together are about 260 kB; keep them under 300 kB.
- Triangles in the light model: 40 for a Track or a pine, 80 for a tree, 400 for
  a loco or a landmark.

## The models

| Script | Models |
|--------|--------|
| `trains.py` | `loco`, `coach`, `freight`, `caboose` (at most 1.04 long, 0.5 wide, 0.9 high, wheels on z = 0, body in `tint`), `track` (one Slot: exactly 1.1 along X, 0.62 wide, at most 0.16 high: ballast, wooden sleepers, two steel rails, and a flat inlay between the rails in `tint`; must read as an empty track, never as a train) |
| `cities.py` | `station`, `station-adobe`, `station-port`, `station-grand` (radius at most 0.6), `house`, `townhouse`, `adobe-house`, `tower`, `warehouse` (radius at most 0.4) |
| `landmarks.py` | `needle` (Seattle), `gate-bridge` (San Francisco), `ferris-wheel` (Los Angeles), `casino` (Las Vegas), `arch` (St. Louis), `statue` (New York), `skyscrapers` (Chicago), `capitol` (Washington), `oil-derrick` (Houston), `rocket` (Miami), `steamboat` (New Orleans), `guitar` (Nashville), `balloon` (Albuquerque, its middle at z = 0), `silo` (Fargo), `lighthouse` |
| `nature.py` | `tree`, `tree-tall` (crown in `tint`), `pine` (crown in `tint`), `palm`, `cactus`, `bush` (`tint`), `rock`, `mesa`, `mountain`, `mountain-small`, `wheat`, `barn`, `windmill` (no blades), `windmill-blades` (the hub at the origin, turning about Y), `bison`, `sailboat`, `whale`, `cloud` |
| `table.py` | `mug`, `pocket-watch`, `ticket-punch`, `card-stack`, `spare-trains` (`tint`), `lamp` |
| `board.py` | Not a model: the baked Board, see above |
| `cards.py` | Pictures, not models: the Train card art in `apps/client/public/cards/` |
