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

## Take a task

Open the [issues](../../issues), pick one that nobody is assigned to, and
assign yourself. That is the claim. Then follow the workflow in `AGENTS.md`.

## License

The code is MIT. See [`LICENSE`](LICENSE). Every art asset is our own or CC0,
and `ASSETS.md` lists the source of each one.
