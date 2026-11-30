# Dress Claytable

## Add a prop type

1. Add a named recipe to the kit object in `src/kit.ts`. Each call to `p` places one rounded block, bean, or peak.
2. Give each part local x, y, z, three dimensions, and a colour. Blocks use full dimensions. Beans use radii. Peaks use horizontal radii and full height. Use the recipe's size argument to scale the parts.
3. Add a row to `landmarks` in `src/content.ts`. Use the recipe name, city ID, x and z offsets, surface height, and size. Land is at 0.53 and sea is at -1.155.
4. Build the look and run the gallery check below. Inspect the screenshot for clearance around the city label and route slots.

## Add a city and station

1. Add a record to `extraCities` in `src/content.ts`. Give it a unique id, name, longitude, and latitude within the board outline.
2. Build and check the look. The city list supplies the station, label, and space around the station. A new city starts with no routes.

## Add a terrain region

1. Add a record to `extraRegions` in `src/content.ts`. Give it a name, kind, and a polygon of longitude-latitude pairs inside the land outline.
2. Use an existing dressing kind or add an entry to `dressing`. Set the ground colour, prop name, target count, and tint choices. Omit the prop for bare terrain.
3. Build and inspect the polygon edges. The seeded scatter skips stations and slots. Small regions may fit fewer pieces than requested.

## Check the result

Set up a scratch folder as `prototypes/README.md` says, then start Vite
from the claytable folder.

    npx vite

Open the address Vite prints. Check that the board shows eight Cities and
fifteen Routes, that clicking the claim button drops clay Wagons onto the
Denver to Chicago Route, and that the browser console has no errors.
Compare the board with `shot.png`.

The automated check that made `shot.png` lives in the team's local
prototype folder, not in this repo. `apps/client` gets its own check (#15).

## Content test

The lighthouse off San Francisco uses five kit parts. Its recipe occupies seven lines in `src/kit.ts`. Its placement occupies one line in `src/content.ts`. The complete addition took two files and eight lines. It uses the existing block, bean, and peak batches.
