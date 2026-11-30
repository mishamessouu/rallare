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
`apps/server` lands. One Node process runs the Rules engine, holds every Game
state, and serves the pages and a WebSocket on the same port. Each browser
gets only its own Player view.

Build the pages and the server once after each pull:

    npm run build:online -w apps/hotseat

Start the server. It listens on 127.0.0.1:8122:

    npm run online -w apps/hotseat

Environment variables:

- `PORT`: the port, default `8122`.
- `HOST`: the address to bind, default `127.0.0.1`.
- `DATA_DIR`: where each Game record is saved as JSON after every accepted
  Action, default `~/.local/share/rallare-online/games`. A restart replays
  the records, so Games and Seat links survive it.

To play over the internet, put an HTTPS tunnel in front of the port, for
example Tailscale Funnel or Cloudflare Tunnel. The pages use relative
addresses, so no extra setup is needed. The Host opens the tunnel address,
creates the Game, and sends each Player their secret Seat link. Open the Host
page through the tunnel address, so the links carry that address. Anyone who
can reach the page can create a Game (at most 50 in memory), and anyone with a
Seat link plays that Seat.

Test the room logic, then play a whole 3-Player Game through the server in a
headless browser (it builds first, and saves screenshots to
`apps/hotseat/test/shots/`):

    npx vitest run apps/hotseat/test/online.test.ts
    npm run test:online -w apps/hotseat

## Take a task

Open the [issues](../../issues), pick one that nobody is assigned to, and
assign yourself. That is the claim. Then follow the workflow in `AGENTS.md`.

## License

The code is MIT. See [`LICENSE`](LICENSE). Every art asset is our own or CC0,
and `ASSETS.md` lists the source of each one.
