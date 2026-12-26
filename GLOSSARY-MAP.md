# Glossary Map

rallare has three bounded contexts. Each has its own language. The same real
thing can have a different word in each context, and that is on purpose.

## Contexts

- [Rules](./packages/engine/GLOSSARY.md): what a game is, what is legal, and
  who wins. Lives in `packages/engine`, with its map data in `packages/maps`.
- [Rooms](./apps/server/GLOSSARY.md): how people find each other, sit down,
  stay connected, and send their moves. Lives in `apps/server`.
- [Board](./apps/client/GLOSSARY.md): what the table looks like and how a
  person touches it. Lives in `apps/client`.

## Relationships

- **Rooms → Rules**: a Room holds one Game and calls the Rules interface
  (`setup`, `apply`, `view`, `legalActions`, `score`). Rooms never decides a
  rule. `apply` refuses a malformed Action with `invalidAction`, so Rooms may
  pass an Action through unchecked. A Seat in Rooms becomes a Player in Rules when the Game starts.
- **Rooms → Board**: Rooms sends each person their own Player view and the
  public Game events. Board sends Actions back. The message shapes are in
  `apps/server/PROTOCOL.md`.
- **Board ↔ Rules**: shared types only (`Action`, `PlayerView`, `GameMap`).
  Board never calls `apply`. It draws what Rooms tells it.
- **Rules → Board (map data)**: a Map gives Cities and Routes. Board turns
  each Route into a Track with Slots of equal length.
