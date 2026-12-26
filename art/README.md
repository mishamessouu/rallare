# The clay models

Every 3D model of the Board is made by a Python script in this folder, with
Blender. No outside art (ADR-0003). `clay.py` has the shared helpers; read its
first lines before you write a model.

Make the models (Blender 5.3 or later, no window needed):

    blender -b --factory-startup -P art/trains.py -- --preview /tmp/preview loco
    node art/pack.mjs loco

The first command writes `art/out/loco.glb` (not committed) and a picture of
it. The second writes the small file the Board loads,
`apps/client/public/models/loco.glb` (committed). Leave the names out to make
all of them.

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
  copies. All models together are about 410 kB; keep them under 450 kB.

## The models

| Script | Models |
|--------|--------|
| `trains.py` | `loco`, `coach`, `freight`, `caboose` (at most 1.04 long, 0.5 wide, 0.9 high, wheels on z = 0, body in `tint`), `track` (one Slot: exactly 1.1 along X, 0.62 wide, at most 0.16 high: ballast, wooden sleepers, two steel rails, and a flat inlay between the rails in `tint`; must read as an empty track, never as a train) |
| `cities.py` | `station`, `station-adobe`, `station-port`, `station-grand` (radius at most 0.6), `house`, `townhouse`, `adobe-house`, `tower`, `warehouse` (radius at most 0.4) |
| `landmarks.py` | `needle` (Seattle), `gate-bridge` (San Francisco), `ferris-wheel` (Los Angeles), `casino` (Las Vegas), `arch` (St. Louis), `statue` (New York), `skyscrapers` (Chicago), `capitol` (Washington), `oil-derrick` (Houston), `rocket` (Miami), `steamboat` (New Orleans), `guitar` (Nashville), `balloon` (Albuquerque, its middle at z = 0), `silo` (Fargo), `lighthouse` |
| `nature.py` | `tree`, `tree-tall` (crown in `tint`), `pine` (crown in `tint`), `palm`, `cactus`, `bush` (`tint`), `rock`, `mesa`, `mountain`, `mountain-small`, `wheat`, `barn`, `windmill` (no blades), `windmill-blades` (the hub at the origin, turning about Y), `bison`, `sailboat`, `whale`, `cloud` |
| `table.py` | `mug`, `pocket-watch`, `ticket-punch`, `card-stack`, `spare-trains` (`tint`), `lamp` |
| `cards.py` | Pictures, not models: the Train card art in `apps/client/public/cards/` |
