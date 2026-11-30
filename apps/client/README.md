# The 3D Board (Claytable)

The Board context: the 3D table and Room Lobby a Player plays on, on React Three
Fiber (ADR-0006) in the Claytable Look (ADR-0004). Read `GLOSSARY.md` first.

For now it speaks the online stop-gap Room Lobby protocol
(`apps/hotseat/online/protocol.ts`, issues #42 and #58), the same as the 2D Room
page (`apps/hotseat/play.html`), so it runs against both the Node server and the
Cloudflare Worker with no server change. The Board holds no rules: it draws what
the server sends and sends Lobby requests or Game Actions back.

![The 3D Board in a test Game](shot.png)

## Run it

From the repo root. Build the 3D Board:

    npm run build -w apps/client

Build and start the online server. It serves the front page at `/`, the 3D Room
Lobby and Board at `/r/<Room code>`, the 2D fallback at `/r2d/<Room code>`, and
the 5-minute interactive tutorial at `/tutorial`:

    npm run build:online -w apps/hotseat
    PORT=8140 npm run online -w apps/hotseat

Open `http://127.0.0.1:8140/`, create a Room, and send the single Join link
(`/r/<Room code>`) to your friends.

## Check it

    npm test                              # Slot lengths, views, land, and the rest
    npm run typecheck
    npm run size -w apps/client           # first download under 1 MB gzip (after a build)
    npm run test:online -w apps/client    # a full 3-Player Game in headless Chromium

Add `?stats=1` to a Room link to see frames per second and draw calls. With it,
the Board draws every frame. Without it, the Board draws only when something
changes.

## Where things are

| Path | What |
|------|------|
| `src/board/tracks.ts` | The projection and the Tracks: Slots of one length, bent where needed. Pure |
| `src/board/views.ts` | Five fixed camera views (Full Map, West, Central, East, Top-Down). Pure |
| `src/board/world.ts` | Builds the table, land, Props, Stations, Slots, glowing halos/beacons, and Wagons, all instanced |
| `src/board/Board.tsx` | The R3F scene: camera presets, picking, Lit routes, Ticket path beacons, Claim animation, labels |
| `src/board/labels.ts` | Places City labels so none covers another |
| `src/board/kit.ts`, `content.ts`, `land.json` | The Kit and the content. See `CONTENT.md` |
| `src/ticket-path.ts` | The Ticket path: the cheapest way along the Tracks for a Destination ticket. Pure |
| `src/room.ts` | The WebSocket Connection to one Room (Lobby + Game + Play again) |
| `src/lobby.tsx` | Claytable Join screen, Room Lobby (invite link, colours, Ready, Quick Start), and Gone screen |
| `src/rules-modal.tsx` | In-Lobby and in-Game Rules card modal, reading live numbers from `@rallare/engine` |
| `src/sound.ts` | Synthesized Web Audio cues (Your Turn, Ticket connected, Final round) |
| `src/App.tsx`, `src/hud.tsx` | The screens around the table, Colour symbols, Claimable quick-picker, ViewBar |
| `src/messages.ts` | The Message table: every word on screen |

## Driving the Board from a script

`Board` (in `src/board/Board.tsx`) takes everything it draws as props:
claims, Player colours, Lit routes, the chosen Route, the Ticket path,
focus Cities, Ticket flags, and the active camera View preset. It reports
clicks and hovers through `onRoute` and `onHover`. It holds no game state
of its own, so a script, such as a tutorial made of steps, can drive it
with made-up props and no server.
