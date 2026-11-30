# Architecture

TypeScript everywhere, in one npm workspace.

```
packages/engine   pure rules: setup, legal actions, apply, player view, scoring
packages/maps     map JSON files and the map validator
packages/bots     bots that pick actions through the engine; the bot-game runner
apps/server       Cloudflare Worker: one Durable Object for each room
apps/client       3D browser client (look and engine choice pending)
```

## The engine

The engine is a set of pure functions over a plain JSON game state.
See `packages/engine/src/types.ts` for the types.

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
- `legalActions` lets bots and tests explore the game without knowing rules.

## The room server

One Cloudflare Durable Object per room. It holds the game state in memory and
in Durable Object storage, so a room survives a restart.

1. A person creates a room and gets a room code and a join link.
2. Each person opens the link, picks a seat and a name. No accounts in v1.
3. Empty seats can take a bot.
4. The host starts the game. The server calls `setup`.
5. A client sends `{ type: "action", action }` over a WebSocket.
6. The server calls `apply`. On success it sends each connected player their
   own `view` and the public events. On error it tells only the sender.
7. A player who reconnects gets their view again.

The full message protocol goes in `apps/server/PROTOCOL.md` with the first
server pull request.

## The client

The client renders a player view and turns clicks into actions. It holds no
rules. The 3D look and the rendering engine are being chosen from prototypes;
see `docs/decisions.md` rows 5 and 6. Until then, client work is limited to
code that does not depend on the look, such as the lobby screens.

## Tests

- Unit tests for every rule, in `packages/engine/test`.
- The bot-game test: four bots play many full games with fixed seeds. Every
  game must end, every action must be legal, and the scores must add up.
  This runs in CI on every pull request.

## Hosting

Static client on Cloudflare Pages, room server on Cloudflare Workers with
Durable Objects. Both fit the free tier for a game among friends.
