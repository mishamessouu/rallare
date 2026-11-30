# Architecture

TypeScript everywhere, in one npm workspace. Three bounded contexts (ADR-0002):
Rules, Rooms, and Board. `GLOSSARY-MAP.md` names them and their seams.

```
packages/engine   Rules: the pure engine (setup, apply, view, legalActions, score)
packages/maps     Rules: Map JSON files and the Map validator
apps/server       Rooms: Cloudflare Worker, one Durable Object for each Room
apps/client       Board: the 3D Claytable client (engine choice pending)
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
  that happened, or an error that says why the action is illegal.
- The random generator state lives inside `GameState`. No other randomness.
- `legalActions` lets the Board highlight legal moves and lets tests explore
  the Game without knowing rules.
- Each Action has its own file inside the engine. Those files are
  implementation. Tests go through `apply`, like every other caller.

## The Room server (Rooms context)

One Cloudflare Durable Object per Room (ADR-0005, proposed). It holds the game state in memory and
in Durable Object storage, so a room survives a restart.

1. The Host creates a Room and gets a Room code and a Join link.
2. Each Guest opens the Join link, picks a Seat and a name. No accounts in v1.
3. The Host starts the Game. Each Seat becomes a Player. The server calls `setup`.
4. A client sends `{ type: "action", action }` over a WebSocket.
5. The server calls `apply`. On success it sends each connected player their
   own `view` and the public events. On error it tells only the sender.
6. A Guest who reconnects gets their Player view again. Until then the Game
   waits for them. No Bot plays in their place.

The full message protocol goes in `apps/server/PROTOCOL.md` with the first
server pull request.

## The client (Board context)

The client renders a Player view and turns clicks into Actions. It holds no
rules. The Look is Claytable (ADR-0004): every Route is drawn as a curved
Track with Slots of equal length, and Props come from a data-driven Kit. The
rendering engine is still being chosen (React Three Fiber, Babylon.js, or
PlayCanvas). Until then, client work is limited to code that does not depend
on it.

## Tests

- A test for every rule, written first (`tdd` skill), through the Rules
  interface, in `packages/engine/test`.
- The random-play test: a test picks random legal Actions for four Players
  through many seeded Games. Every Game must end, every Action must be
  legal, and the scores must add up. It is a test, not a Bot.
  This runs in CI on every pull request.

## Hosting

Static client on Cloudflare Pages, room server on Cloudflare Workers with
Durable Objects. Both fit the free tier for a game among friends.
