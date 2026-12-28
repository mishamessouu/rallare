# Architecture

TypeScript everywhere, in one npm workspace. Three bounded contexts (ADR-0002):
Rules, Rooms, and Board. `GLOSSARY-MAP.md` names them and their seams.

```
packages/engine   Rules: the pure engine (setup, apply, view, legalActions, score)
packages/maps     Rules: Map JSON files and the Map validator
apps/server       Rooms: Cloudflare Worker, one Durable Object for each Room
apps/client       Board: the Claytable client: a 3D board and a Photo board (ADR-0006, ADR-0007)
prototypes        Throwaway prototypes we learn from. Never imported.
```

## The Rules interface

The engine is a deep module: five pure functions over a plain JSON Game
state, with everything else hidden behind them (ADR-0001). Types are in
`packages/engine/src/types.ts`, the interface in `packages/engine/src/game.ts`.

```ts
setup(config: GameConfig): GameState
legalActions(state: GameState, player: PlayerId): Action[]
apply(state: GameState, player: PlayerId, action: Action): ApplyResult
view(state: GameState, player: PlayerId): PlayerView
score(state: GameState): FinalScore[]
```

- `apply` never mutates its input. It returns the new state and the events
  that happened, or a Rule error: a code for the Board to translate and an
  English message for logs. Rules never return text for a Player.
- The random generator state lives inside `GameState`. No other randomness.
- `legalActions` lets the Board highlight legal moves and lets tests explore
  the Game without knowing rules.
- A Game record replays to the same Game. It holds the full `GameConfig`
  (Seed, Map, Seats in order, rule overrides), the rules version, and the
  ordered list of accepted `{ player, action }` entries. The Player matters
  because starting Destination tickets are kept in any order. The server
  stores it; replays and bug reports come from it.
- Each Action has its own file inside the engine. Those files are
  implementation. Tests go through `apply`, like every other caller.

## The Room server (Rooms context)

One Cloudflare Durable Object per Room (ADR-0005). It holds the Game state in
memory and in Durable Object storage, so a Room survives a restart.

1. The Host creates a Room with their name, and gets a Room code and a Join link.
2. Each Guest opens the Join link and types a name. They get the next free
   Seat and a free colour, and say when they are Ready. No accounts in v1.
3. The Host starts the Game. Each Seat becomes a Player. The server calls `setup`.
4. A client sends `{ type: "action", action }` over a WebSocket.
5. The server calls `apply`. On success it saves the Room, and sends each
   Player their whole picture: their own `view`, their `legalActions`, and
   the last public Game events. On error it sends the Rule error only to the
   sender. It adds each accepted Action to the Game record.
6. A Guest who reconnects gets the same picture again. Until then the Game
   waits for them. No Bot plays in their place. After a minute the others may
   end the Game and go back to the Lobby of the same Room.
7. After the end, Play again brings the same Guests back to the Lobby.

Every message holds the whole picture, never a change to add up. That costs a
few kilobytes for each Action and makes a lost message harmless.

`src/room.ts` is the Room itself, pure and tested without a server.
`src/room-object.ts` stores it and moves the messages. `src/worker.ts` answers
the two HTTP routes.

The full message protocol is in `apps/server/PROTOCOL.md`.

## The client (Board context)

The client renders a Player view and turns clicks into Actions. It holds no
rules: it highlights the legal Actions the server sends. The Look is
Claytable (ADR-0004): every Route is drawn as a curved Track with Slots of
equal length, and Props come from a data-driven Kit. Blender lights everything
that stands still once (ADR-0007). `src/board/Stage.tsx` shows it as the 3D board
on React Three Fiber (ADR-0006), or as the Photo board, in Canvas 2D, on a
computer without a graphics card. Every word on screen comes from `src/messages.ts` or
`src/words.ts`, and every Card colour has a symbol.

Every screen reads the shapes in `apps/client/src/table-state.ts`. They come
from the Room server through `src/room.ts`, or from a Game inside the browser
through `src/local/local-room.ts`, which the tutorial and the sandbox use.

## Tests

- A test for every rule, written first (`tdd` skill), through the Rules
  interface, in `packages/engine/test`.
- The random-play test: a test picks random legal Actions for four Players
  through many seeded Games. Every Game must end, every Action must be
  legal, and the scores must add up. It is a test, not a Bot.
  This runs in CI on every pull request.
- Whole Games of 2, 3 and 4 Players through the real client code and real
  WebSockets against the server in local workerd, with a lost Connection and
  a server restart (`apps/server/test/full-game.test.ts`). In CI too.
- A whole Game in headless browsers (`npm run test:online -w apps/client`).
  CI plays it on the Photo board. Run it by hand with `GPU=1` after a change to the 3D board.

## Hosting

One Cloudflare Worker serves everything from one address: the built client as
static files, and the Rooms under `/rooms`. It fits the free plan for games
among friends; `README.md` has the numbers.
