# The US Map: design notes

How we designed `us.json`, and the numbers that justify it. Real geography
is free to use. The network, the City list, and the Destination tickets are
our own work (ADR-0003). Where our Cities match a well-known board, it is
because they are the largest metro areas of their region. Where we had a
free choice, we chose differently on purpose.

![The US Map](us.svg)

## How to check it

From the repo root:

    npm test                              # the Map validator and the design targets below
    npm run balance -w @rallare/maps      # the balance numbers
    npm run svg -w @rallare/maps          # redraw us.svg and count crossings

Both scripts also take a path to another Map file.

## The Cities (33)

We picked Cities by three rules, in this order:

1. **Population.** The largest metro area of each region is on the Map.
2. **Spread.** No large empty area without a City, and no two Cities so close
   that their Route is shorter than one unit (about 170 km).
3. **Regional identity.** In empty areas we chose the City that people of
   that region know as its rail or road hub.

| Region | Cities | Why these |
|--------|--------|-----------|
| Pacific coast | Seattle, Portland, San Francisco, Los Angeles, San Diego | The coast's largest metro areas. San Diego is the gateway to Phoenix: there is no direct Los Angeles to Phoenix Route |
| Mountain West | Boise, Salt Lake City, Las Vegas, Phoenix, Albuquerque, Denver | One hub for each part of the mountain West. Albuquerque, not a border town, is the Southwest's crossroads |
| Northern Plains | Billings, Fargo, Minneapolis | The northern line stops at the largest city of Montana and of North Dakota |
| Central Plains | Omaha, Kansas City, Oklahoma City | The three river and rail cities between Denver and the Mississippi |
| Texas | Dallas, Houston | The two largest Texas metro areas. A third Texas City made too many length-1 Routes |
| Mississippi and South | St. Louis, Memphis, New Orleans, Nashville, Atlanta, Charlotte | The river cities, then the South's three largest inland metro areas |
| Florida | Tampa, Miami | A two-City peninsula, entered from Atlanta or from Charlotte |
| Great Lakes | Chicago, Detroit, Buffalo | The lakes line. Buffalo gives Boston a second way in, so one Player cannot shut Boston off |
| Northeast | Washington, New York, Boston | The Northeast corridor |

The Map has no Canadian Cities. It is a US Map.

## The network shape

- **The main line is a diagonal.** Double routes run without a break from
  Boise through Salt Lake City, Denver, Kansas City, St. Louis, and
  Nashville to Atlanta: north-west to south-east, not coast along coast.
- **Denver is the crossing.** Denver has six neighbours and nine Routes:
  the main line, a Double route south to Albuquerque, and single Routes to
  Billings, Omaha, and Oklahoma City. A Player who holds Denver early
  shapes the Game.
- **The lakes line** runs Omaha, Chicago, Detroit, Buffalo, all Double
  routes, then splits to New York and Boston.
- **Long single Routes cross the empty country**: Seattle to Billings,
  Billings to Fargo, Charlotte to Miami (length 6 or 5). They are cheap to
  block and expensive to lose, which makes them a choice.
- **15 Double routes** sit on the busiest corridors, so four Players do not
  block each other on the main lines.
- `us.svg` has 0 Route crossings and no Route that passes within 12 px of a
  City it does not stop at. `scripts/svg.ts` measures both.

## Route lengths

One stated formula sets every length: **length = round(great-circle km / 170)**.
No Route is shorter than 0.5 units or longer than 6.49 units, so no length
was cut to fit 1 to 6. A test checks every Route against the formula.
The scale of 170 km gave the best mix: enough length for four Players,
four Routes of length 6, and only two Routes of length 1.

## Colours

- The eight card colours each have 24 or 25 units of Route length.
- Each card colour has at least one Route of length 5 or 6, so no colour is
  worth less for a long Claim.
- No City has two Routes of the same card colour. Denver has nine Routes and
  there are eight colours, so Denver to Oklahoma City is grey.
- Grey routes are 17 Routes and 17% of all length: both length-1 Routes,
  nine short connectors, one Route of four Double routes, and three longer
  links (Boise to Billings, Chicago to Nashville, Denver to Oklahoma City).
  Grey routes make a detour cheaper, which helps a blocked Player.

We set the colours with a balancing pass: give each Route, longest first,
the colour with the least length so far that its Cities do not already have.
Then swap colours between pairs of Routes while the spread gets smaller and
no City gets a second Route of one colour. We checked the result by eye on
`us.svg`.

## Destination tickets (30)

- Points are the shortest path length between the two Cities, in units of
  Route length. The validator allows 2 points of difference
  (`DEFAULT_TICKET_TOLERANCE`), so a playtest can add a bonus to a hard
  Destination ticket without a validator change. Today every Destination
  ticket is at exactly its shortest path.
- Three bands: 11 short (4 to 8 points), 12 medium (9 to 14), 7 long
  (17 to 22). The longest is 22 points: about half of one Player's 45 Train
  pieces. We left out corner-to-corner Destination tickets (26 or more points), because one
  of them would take most of a Player's Game.
- Every City is on one to three Destination tickets.

## Size and pacing (pillar 5)

The target is a four-Player Game in 30 minutes or less.

- **Train pieces set the length of a Game, not the Map.** The Game ends when
  one Player is down to 2 pieces. That Player has placed 43 pieces. At the
  mean Route length of 3.15, that is about 14 Claims and 20 Turns of drawing
  cards: about 35 Turns for each Player, 140 Turns in all. 30 minutes then
  allows about 13 seconds for each Turn. This estimate leaves out Turns spent
  on drawing Destination tickets.
- **The Map keeps Turns short.** 233 units of Route length for 180 Train
  pieces (1.29 for each piece) leaves room, so a blocked Player still has a
  near detour and does not stop to replan. With two or three Players only one
  Route of each Double route opens, and the ratio is 1.43 (three Players) and
  2.14 (two Players).
- **Routes of length 3 to 4 are the middle** of the histogram, so a Claim
  places three pieces on average and a Game needs fewer Claim Turns.
- **v1 keeps the real rules**, 45 Train pieces included. If Games run long,
  we first find out where the time goes in our own Games. The screen can
  remove dead time (`docs/pillars.md`, pillar 5) without a rule change.

## Measured

Two measurements, both on this Map:

- **Random play** (`packages/engine/test/random-play.test.ts`, 1,000 Games of
  random legal Actions). Median Game length: 110 Turns with 2 Players, 144
  with 3, 185 with 4. A Player had no Route to claim at the start of 6% of the Turns.
- **Sensible play** (the fixed policy in `apps/client/src/local/autoplay.ts`,
  1,500 Games for each number of Players, run once by hand in December 2026).
  Every Game ended through the Final round.

| Players | Median Turns | Median score | Median winning margin | Routes claimed | Tickets completed | First Player wins or shares |
|---|---|---|---|---|---|---|
| 2 | 75 | 101 | 31 | 26 | 86% | 52% |
| 3 | 111 | 91 | 20 | 39 | 78% | 39% |
| 4 | 147 | 91 | 14 | 53 | 82% | 28% |

What we read from it, with 200 of those Games for each number of Players:

- **Pacing.** 147 Turns with four Players is close to the estimate of 140.
- **No dead City.** The quietest one is Tampa: on a Claimed route in 22% of
  the Games with 2 Players and 67% with 4. The quietest Route, Buffalo to New
  York, is claimed in 7% and 28%.
- **Two Players** meet less: 26 Routes of the 59 they can claim. Fewer
  Destination tickets or pieces would change the rules, so we keep it.
- **Long tickets are a gamble.** Up to 13 points, 71% or more are completed.
  From 17 points it is 36% to 83%, and the 22-point ticket fails more often
  than not. The policy plans simply, so people should do better. We keep the
  points at the shortest path, and look again after real Games.
- No number called for a change to `us.json`.

## Not measured yet

- How it plays with people, and how many minutes a Game takes.
- Whether Denver is too strong as the crossing.
- The first Player wins a little more than an even share with 3 and 4 Players.
