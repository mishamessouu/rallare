# rallare

A browser board game about building railways. Two to four players claim train
routes between real cities, race to connect their secret destinations, and
fight for the longest line. It plays in desktop Chrome and Safari, with a 3D
board, or with a Photo of it on a computer without a graphics card.

The name comes from the Swedish word for the workers who built the railways.

![The table in the middle of a Game](apps/client/shot.jpg)

## Status

The game is playable from start to end. Two to four friends meet in a Room
through one link, choose names and colours, and play the full rules on a
clay map of the United States, each in their own browser. A reload, a lost
Connection or a server restart does not lose the Game. There is a tutorial at
`/tutorial`. No accounts, no Bots, and no Turn timer: the Game waits for a
Player who is away. After a minute the others may end it and go back to the
Lobby.

## Play on your own machine

You need Node 24 or newer.

    npm install
    npm run dev

Open the address it prints, http://localhost:8787. To play against yourself,
open the Join link in a private window or another browser: two tabs of the
same browser are the same Guest.

## Put it online

The whole game is one Cloudflare Worker: the pages as static files, and one
Durable Object for each Room.

1. Make a free account at https://dash.cloudflare.com and run
   `npx wrangler login` in `apps/server`.
2. Run `npm run deploy` in this folder.
3. Open the `workers.dev` address it prints, create a Room, and send the Join
   link to your friends.

What the free plan gives you: the files and models are free without a limit.
Opening a Room page or a Connection counts toward 100,000 requests each day.
The Rooms share 100,000 saved changes and about 28 hours of awake time each
day, all Rooms together. One Game saves about 250 changes, so that is plenty
for friends and not for a crowd. When a daily limit is reached, Rooms stop
until 00:00 UTC; the Games are still there after it. Anyone with the address
can create a Room, up to 20 a minute from one IP address. A Room is deleted 7
to 8 days after the last thing that happened in it.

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

## Work on it

| Command | What it does |
|---------|--------------|
| `npm test` | Every test, whole Games against the real server too |
| `npm run typecheck` | Checks the types |
| `npm run build` | Builds the client into `apps/client/dist` |
| `npm run dev -w apps/client` | The client alone on port 8141, reloading as you type. It uses the server from `npm run dev` |
| `npm run size -w apps/client` | Checks the download of both boards against pillar 2 |
| `npm run test:online -w apps/client` | A whole Game in headless browsers on the Photo board. With `GPU=1`: on the 3D board |
| `node apps/client/test/speed.mjs` | How heavy the game is on a computer without a graphics card |
| `npm run dev -w apps/hotseat` | The flat hot-seat table on port 8120: one screen that you pass around |

How the client talks to the server: [`apps/server/PROTOCOL.md`](apps/server/PROTOCOL.md).

## Take a task

Open the [issues](../../issues), pick one that nobody is assigned to, and
assign yourself. That is the claim. Then follow the workflow in `AGENTS.md`.

## License

The code is MIT. See [`LICENSE`](LICENSE). Every art asset is our own or CC0,
and `ASSETS.md` lists the source of each one.
