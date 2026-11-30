# rallare

A browser board game about building railways. Two to four players claim train
routes between real cities, race to connect their secret destinations, and
fight for the longest line. It plays in desktop Chrome and Safari, with a 3D
board.

The name comes from the Swedish word for the workers who built the railways.

## Status

Day one. The rules, the architecture, and the first tasks are written down.
The 3D look is still being chosen from a set of prototypes. Work that does not
depend on the look (rules engine, map data, scoring, room server, bots) can
start now.

## Start here

Read these four files, in this order:

1. [`AGENTS.md`](AGENTS.md): how we work. Your coding agent reads this first.
2. [`CONTEXT.md`](CONTEXT.md): the words we use for the game's parts.
3. [`docs/rules.md`](docs/rules.md): the rules of v1.
4. [`docs/architecture.md`](docs/architecture.md): the packages and how they talk.

Decisions and their reasons are in [`docs/decisions.md`](docs/decisions.md).
The plan is in [`docs/roadmap.md`](docs/roadmap.md).

## Run it

Install the dependencies once:

    npm install

Run every test:

    npm test

Check the types:

    npm run typecheck

## Take a task

Open the [issues](../../issues), pick one that nobody is assigned to, and
assign yourself. That is the claim. Then follow the workflow in `AGENTS.md`.

## License

The code is MIT. See [`LICENSE`](LICENSE). Every art asset is our own or CC0,
and `ASSETS.md` lists the source of each one.
