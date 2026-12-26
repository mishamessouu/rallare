# Dress the Claytable Board

Props, Terrain regions, and landmarks are data. A new one needs no change
to the Board's code (docs/pillars.md, pillar 7).

## Add a Prop

1. Add a named recipe to `kit` in `src/board/kit.ts`. Each call to `p`
   places one rounded block, bean, or peak.
2. Give each part local x, y, z, three sizes, and a colour. Blocks use full
   sizes. Beans use radii. Peaks use horizontal radii and full height. Scale
   the parts with the recipe's size argument.
3. Use it: as the `prop` of a Terrain region kind in `dressing`, or as a
   landmark (below). Both are in `src/board/content.ts`.

## Add a landmark

Add a row to `landmarks` in `src/board/content.ts`: the recipe name, the
City id from the Map, x and z offsets from the Station, the surface height
(`LAND_TOP` for land, `SEA` for the sea), and a size.

## Add a Terrain region

1. Add a record to `regions` in `src/board/land.json`: a name, a kind, and a
   polygon of longitude-latitude pairs inside the land outline.
2. Use a kind that `dressing` in `src/board/content.ts` knows, or add one:
   a ground colour, a Prop, a target count, and tints. Leave out the Prop for
   bare ground.
3. The seeded scatter keeps Props off Stations and Slots, so a small region
   may get fewer Props than its count.

## Cities and Routes

Cities and Routes come from the Map (`packages/maps/us.json`), not from
here. The Board lays a Track for every Route with Slots of one length
(`src/board/tracks.ts`). `test/land.test.ts` fails if a City of the Map is
outside the land outline.

## Check the result

Build and run the online server as `README.md` says, open a Seat link, and
compare the board with `shot.png`. `npm run test:online -w apps/client`
plays a full Game and saves screenshots in `test/shots/`.
