# The 3D Board (Claytable)

The Board context: the table and Room Lobby a Player plays on, in the Claytable
Look (ADR-0004). It shows a 3D board on React Three Fiber (ADR-0006), or a Photo
board on a computer without a graphics card (ADR-0007). Read `GLOSSARY.md` first.

It holds no rules: it draws what the Room server sends and sends Lobby requests
or Actions back (`apps/server/PROTOCOL.md`).

![The Board in a test Game](shot.jpg)

## Run it

From the repo root:

    npm run dev                     # the whole game at http://localhost:8787
    npm run dev -w apps/client      # in a second terminal: the client at http://127.0.0.1:8141, reloading as you type

`/sandbox.html` on the second address is the table with a local Game and no
server. To look at the Board while you work:

    GPU=1 node apps/client/test/shot.mjs /tmp/x.png "seed=7&turns=60&pace=0"

## Check it

    npm test                              # Slot lengths, views, land, and the rest
    npm run typecheck
    npm run size -w apps/client           # how much each board downloads (after a build)
    GPU=1 npm run test:online -w apps/client    # a full Game in headless Chromium, needs a graphics card; PLAYERS=2..4, MAX_TURNS=n

Add `?stats=1` to a Room link to see frames per second and draw calls. With it,
the Board draws every frame. Without it, the Board draws only when something
changes.

## Where things are

| Path | What |
|------|------|
| `src/main.tsx` | The way in: the address decides the page |
| `src/table-state.ts` | What every screen reads, and what it can ask for |
| `src/room.ts` | The Connection to one Room, and the only file that knows the server's messages |
| `src/local/` | A whole Game in this browser behind the same interface, for the tutorial and the sandbox |
| `src/home.tsx`, `src/lobby.tsx` | The front page, the Join screen and the Lobby |
| `src/App.tsx`, `src/hud.tsx` | The table and everything around it |
| `src/moments.tsx`, `src/end-screen.tsx` | What happens on screen when something happens, and the end |
| `src/board/` | The 3D board and the Photo board. `Stage.tsx` is their interface, `CONTENT.md` lists the files |
| `src/tutorial/` | The tutorial at `/tutorial` |
| `src/messages.ts`, `src/words.ts` | Every word on screen: `words.ts` has the log and the tutorial |

## Driving the Board from a script

`Stage` (in `src/board/Stage.tsx`) takes everything it draws as props:
claims, Player colours, Lit routes, the chosen Route, the Ticket path,
focus Cities, Ticket flags, and the active camera View preset. It reports
clicks and hovers through `onRoute` and `onHover`. It holds no game state
of its own, so a script, such as a tutorial made of steps, can drive it
with made-up props and no server.
