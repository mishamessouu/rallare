# One pure Rules engine, and the server decides

All game rules live in one pure TypeScript package (`packages/engine`) with no I/O, no clock, and no randomness except a Seed carried in the Game state. The Rooms server runs it and holds the only true Game state. The Board and the tests call the same engine and never copy a rule. We chose this over rules in the client (easy to cheat, and four copies of the rules drift apart) and over a general game framework (more to learn than our rules are worth). It also lets a test play thousands of random Games with no browser.

## Consequences

- Hidden information (hands, Destination tickets) leaves the server only inside that Player's own Player view.
- Every rule is tested through the engine's interface: `setup`, `apply`, `view`, `legalActions`, `score`. The per-Action modules inside the engine are implementation, not interface.
