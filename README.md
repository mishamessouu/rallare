# rallare

A browser board game about building railways. Two to four players claim train
routes between real cities, race to connect their secret destinations, and
fight for the longest line. It plays in desktop Chrome and Safari, with a 3D
board.

The name comes from the Swedish word for the workers who built the railways.

## Status

Day one. The rules, the architecture, and the first tasks are written down.
The 3D Look is Claytable (ADR-0004), on React Three Fiber (ADR-0006).
Rules, Map data, Rooms, and the Board can all start now.

## Start here

We work domain-driven, with [Matt Pocock's skills](https://github.com/mattpocock/skills).
Read these files, in this order:

1. [`AGENTS.md`](AGENTS.md): how we work. Your coding agent reads this first.
2. [`GLOSSARY-MAP.md`](GLOSSARY-MAP.md): the three contexts (Rules, Rooms,
   Board), their words, and where they meet.
3. [`docs/rules.md`](docs/rules.md): the rules of v1.
4. [`docs/architecture.md`](docs/architecture.md): how the contexts fit together.
5. [`docs/pillars.md`](docs/pillars.md): what makes the game worth playing,
   with a number for each pillar. When in doubt, the pillars decide.

Decisions that are hard to reverse are in [`docs/adr/`](docs/adr/).
The scope and the plan are in [`docs/roadmap.md`](docs/roadmap.md).

## Run it

Install the dependencies once:

    npm install

Run every test:

    npm test

Check the types:

    npm run typecheck

Start the Room server on your machine (no Cloudflare account needed):

    npm run dev -w @rallare/server

How a client talks to it: [`apps/server/PROTOCOL.md`](apps/server/PROTOCOL.md).

## Play at one computer

The hot-seat table (`apps/hotseat`) plays a full Game of the real rules on the
US Map, with two to four people passing one screen. Start it:

    npm run dev -w apps/hotseat

Then open http://127.0.0.1:8120 in the browser.

Play a whole Game headless and save screenshots to `apps/hotseat/test/shots/`:

    npm run test:play -w apps/hotseat

### Online play (stop-gap)

A stop-gap online mode lets each Player play from their own browser (#42).
It is not the Rooms server: `apps/hotseat/online/` is deleted when
`apps/server` lands. One Node process runs the Rules engine, holds every Room
and its Game state, and serves the pages and a WebSocket on the same port.
Each browser gets only its own Player view.

How a Game starts (#58):

1. One person opens the front page, types their name, and creates a Room.
   They are the Host. The Room page, `/r/<Room code>`, shows the Lobby and
   the one Join link to copy.
2. Each friend opens the same Join link, types their own name, and chooses a
   free colour. The Lobby shows every Seat (n/4), who is Ready, and who is
   connected. The Host can remove a Seat before the start.
3. When 2 to 4 Guests sit and every Guest is Ready, the Host starts the Game.
   After the start nobody new can join: the Join link says "Game in
   progress".
4. Each browser keeps its own secret Guest token, so a reload or a lost
   Connection returns to the same Seat. The token goes to the server in the
   first WebSocket message, never in an address.
5. After the end screen, "Play again" brings the same Guests back to the
   Lobby of the same Room.

Build the pages and the server once after each pull:

    npm run build:online -w apps/hotseat

Start the server. It listens on 127.0.0.1:8122:

    npm run online -w apps/hotseat

Environment variables:

- `PORT`: the port, default `8122`.
- `HOST`: the address to bind, default `127.0.0.1`.
- `DATA_DIR`: where each Room record (its Guests and its Game record) is
  saved as JSON after every change, default
  `~/.local/share/rallare-online/rooms`. A Room comes back from its record
  when somebody opens its Join link after a restart, so Rooms, Games, and
  Guest tokens survive it.

To play over the internet, put an HTTPS tunnel in front of the port, for
example Tailscale Funnel or Cloudflare Tunnel. Open the front page through
the tunnel address, so the Join link carries that address. Anyone who can
reach the page can create a Room. At most 50 Rooms stay in memory; a Room
that nobody is connected to leaves memory first and comes back from its
record. Anyone with a Join link can take a free Seat before the Game starts.

Test the Room logic, then play a whole 3-Player Game through the Lobby and
the server in a headless browser (it builds first, and saves screenshots to
`apps/hotseat/test/shots/`). `PORT` chooses the port the test starts the
server on:

    npx vitest run apps/hotseat/test/online.test.ts
    npm run test:online -w apps/hotseat

#### On Cloudflare Workers

The same online mode also runs on Cloudflare Workers, Free plan, at a public
`workers.dev` address, so no home machine has to stay on. It is the same
stop-gap: `apps/hotseat/worker/` is deleted with `apps/hotseat/online/`.
Static Assets serve the pages. Each Room is one Durable Object, named by its
Room code. It stores the Room record in its SQLite storage: one row for the
Room after every Lobby change, and one row for each accepted Action. It
replays the Game when it wakes. The Guests' WebSockets use the Hibernation
API, and the runtime answers the page's keep-alive ping without waking the
Room.

Build the pages and run the Worker on your machine at
http://127.0.0.1:8787. No Cloudflare account is needed:

    npm run dev:cf -w apps/hotseat

Play a whole Game against it in a browser. This starts its own
`wrangler dev` on a free port (or `PORT` and `INSPECTOR_PORT`) and restarts it
mid-game:

    npm run test:online:cf -w apps/hotseat

To test a server that runs already, give its address. The test then skips
the restart check:

    BASE_URL=http://127.0.0.1:8787 node apps/hotseat/test/online-play.mjs

Deploy with an API token that may edit Workers. If the token reaches more
than one account, also set `CLOUDFLARE_ACCOUNT_ID`:

    CLOUDFLARE_API_TOKEN=... npm run deploy:cf -w apps/hotseat

Anyone who can reach the address can create a Room, and each Room is one
Durable Object. The Free plan allows 100,000 requests a day for the Worker
and for Durable Objects, so a stranger who floods it stops play until the
next day (00:00 UTC).

## Take a task

Open the [issues](../../issues), pick one that nobody is assigned to, and
assign yourself. That is the claim. Then follow the workflow in `AGENTS.md`.

## License

The code is MIT. See [`LICENSE`](LICENSE). Every art asset is our own or CC0,
and `ASSETS.md` lists the source of each one.
