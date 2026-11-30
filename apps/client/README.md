# The 3D Board (Claytable)

The Board context: the 3D table a Player plays on, on React Three Fiber
(ADR-0006) in the Claytable Look (ADR-0004). Read `GLOSSARY.md` first.

For now it is the Seat page of the online stop-gap (#42). It speaks the
message protocol in `apps/hotseat/online/protocol.ts`, the same as the 2D
Seat page (`apps/hotseat/play.html`), so it runs against the Node server and
the Cloudflare Worker with no server change. The Board holds no rules: it
draws the state the server sends and sends Actions back.

![The 3D Board in a test Game](shot.png)

## Run it

From the repo root. Build the 3D Board:

    npm run build -w apps/client

Build and start the online server. It serves the Host page at `/`, the 3D
Board at `/board`, and the 2D board at `/play`:

    npm run build:online -w apps/hotseat
    PORT=8140 npm run online -w apps/hotseat

Open `http://127.0.0.1:8140/`, create a Game, and open a Seat link. Each
row on the Host page also has a link to the same Seat on the 2D board.

## Check it

    npm test                              # Slot lengths, land, and the rest
    npm run typecheck
    npm run size -w apps/client           # first download under 1 MB gzip (after a build)
    npm run test:online -w apps/client    # a full 3-Player Game in headless Chromium

Add `&stats=1` to a Seat link to see frames per second and draw calls.
With it, the Board draws every frame. Without it, the Board draws only when
something changes.

## Where things are

| Path | What |
|------|------|
| `src/board/tracks.ts` | The projection and the Tracks: Slots of one length, bent where needed. Pure |
| `src/board/world.ts` | Builds the table, land, Props, Stations, Slots, and Wagons, all instanced |
| `src/board/Board.tsx` | The R3F scene: camera fit, picking, Lit routes, Claim animation, labels |
| `src/board/labels.ts` | Places City labels so none covers another |
| `src/board/kit.ts`, `content.ts`, `land.json` | The Kit and the content. See `CONTENT.md` |
| `src/ticket-path.ts` | The Ticket path: the cheapest way along the Tracks for a Destination ticket. Pure |
| `src/seat.ts` | The WebSocket Connection to one Seat |
| `src/App.tsx`, `src/hud.tsx` | The screens around the table |
| `src/messages.ts` | The Message table: every word on screen |

## Driving the Board from a script

`Board` (in `src/board/Board.tsx`) takes everything it draws as props:
claims, Player colours, Lit routes, the chosen Route, the Ticket path, and
Ticket flags. It reports clicks and hovers through `onRoute` and `onHover`.
It holds no game state of its own, so a script, such as a tutorial made of
steps, can drive it with made-up props and no server.
