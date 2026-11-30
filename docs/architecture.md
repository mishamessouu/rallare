# Architecture

TypeScript everywhere, in one npm workspace. Three bounded contexts (ADR-0002):
Rules, Rooms, and Board. `GLOSSARY-MAP.md` names them and their seams.

```
packages/engine   Rules: the pure engine (setup, apply, view, legalActions, score)
packages/maps     Rules: Map JSON files and the Map validator
packages/bots     Rules: Bots that choose legal Actions; the bot-game runner
apps/server       Rooms: Cloudflare Worker, one Durable Object for each Room
apps/client       Board: the 3D Claytable client on React Three Fiber (ADR-0006)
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
- `legalActions` lets Bots and tests explore the Game without knowing rules.
- A Game record replays to the same Game. It holds the full `GameConfig`
  (Seed, Map, Seats in order, rule overrides), the rules version, and the
  ordered list of accepted `{ player, action }` entries. The Player matters
  because starting Destination tickets are kept in any order. The server
  stores it; replays and bug reports come from it.
- Each Action has its own file inside the engine. Those files are
  implementation. Tests go through `apply`, like every other caller.

## The Room server (Rooms context)

One Cloudflare Durable Object per Room (ADR-0005, proposed). It holds the game state in memory and
in Durable Object storage, so a room survives a restart.

1. The Host creates a Room and gets a Room code and a Join link.
2. Each Guest opens the Join link, picks a Seat and a name. No accounts in v1.
3. Empty Seats can take a Bot.
4. The Host starts the Game. Each Seat becomes a Player. The server calls `setup`.
5. A client sends `{ type: "action", action }` over a WebSocket.
6. The server calls `apply`. On success it sends each connected player their
   own `view`, their `legalActions`, and the public events. On error it
   sends the Rule error only to the sender.
7. A Guest who reconnects gets their Player view again.
8. A Turn timer runs. When a Connection is lost or the timer ends, a Bot
   plays that Seat until the Guest comes back (`docs/pillars.md`, pillar 5).

The full message protocol goes in `apps/server/PROTOCOL.md` with the first
server pull request.

## The client (Board context)

The client renders a Player view and turns clicks into Actions. It holds no
rules: it highlights the legal Actions the server sends. The Look is
Claytable (ADR-0004): every Route is drawn as a curved Track with Slots of
equal length, and Props come from a data-driven Kit. It runs on React Three
Fiber (ADR-0006). The starting point is `prototypes/claytable/`. Every word
on screen comes from one message table, and every Card colour has a symbol.

## Tests

- A test for every rule, written first (`tdd` skill), through the Rules
  interface, in `packages/engine/test`.
- The bot-game test: four bots play many full games with fixed seeds. Every
  game must end, every action must be legal, and the scores must add up.
  This runs in CI on every pull request.

## Hosting

Static client on Cloudflare Pages, room server on Cloudflare Workers with
Durable Objects. Both fit the free tier for a game among friends.
