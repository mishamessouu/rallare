# Design pillars

The goal past v1 is a game that strangers around the world open from a link
and play again the next day. v1 stays small: four friends, one full Game
online (`roadmap.md`). The pillars say what every v1 choice must keep
possible. Each pillar has a number, so we can check it instead of argue.

When two pillars conflict, the higher one wins.

## 1. Fair and trustworthy

The server decides every Action, and hidden cards never leave it.

- A Player view never contains another Player's hand or tickets, the deck
  order, or the random generator state. A test proves it.
- A Game record is the full setup input (Seed, Map, Seats in order, rule
  overrides), the rules version, and every accepted Action in order with
  the Player who took it. Replaying a Game record gives the same Game,
  every time.
  Replays, bug reports, balance data, and spectators all come from this.

## 2. In a Game in seconds

A Join link puts a person in a Seat with no account and no install.

- From opening the Join link to the first rendered Board: under 3 seconds
  on a normal home connection.
- First download: under 1 MB gzip, 3D engine included. The Claytable
  prototype is about 310 kB.

## 3. Readable at a glance

A Player sees who is winning and what they can claim in two seconds.

- Every Card colour has its own symbol on the Card and on the Track, so
  colour-blind Players can play. Colour alone never carries meaning.
- One default camera shows the whole Map with every City name readable.

## 4. Every Turn feels good

The physical feel of clay Wagons dropping onto the table is our signature.

- Every click answers within 100 ms, before the server replies.
- The Board shows the legal Actions on hover. The server sends them with
  each Player view, so the Board holds no rules.
- 60 frames per second on a five-year-old laptop with integrated graphics.
  Every Claim animation can be skipped.

## 5. Nobody waits for long

Online games die when one Player walks away.

- A Turn timer, and a Bot takes over a Seat whose Connection is lost.
  The Guest gets the Seat back when they reconnect.
- A four-Player Game takes 30 minutes or less. The bot-game test and our
  own Games measure it. If it runs long, the rules config (Train pieces,
  Map size) changes before the rules do.

## 6. Built for the world

- The Rules never return text for a Player. They return a Rule error code
  and Game events. The Board turns those into words.
- Every word on screen comes from one message table. English first,
  Swedish second. No text is baked into a 3D asset.

## 7. Content is data

A new Map, Prop, or Terrain region is data that a friend or an agent adds
in a day, with no engine change. The Map validator and the Kit enforce it.

## 8. Our own game

The mechanics are classic. Everything players see is ours (ADR-0003).
The commercial game we play like already has official digital editions,
so a copy of it has no reason to exist. Our reasons to exist: free, in the
browser, in a Game from one link, the Claytable look, and our own twist on
the rules after v1. We choose the twist by playing, not by planning.

## What we measure

| Pillar | Measure | Where |
|--------|---------|-------|
| 1 | View hides private state; Game record replays exactly | Rules tests |
| 2 | Download size; time to first Board | Board CI size check; manual |
| 3 | Colour symbols present | Board review |
| 4 | Frames per second on the reference laptop | Manual, each Board milestone |
| 5 | Median Game length in turns and minutes | Bot-game test; our Games |

## Horizon

Better models make content and code cheap: more Maps, more Props, more
bots. That makes pillar 7 more valuable and pillar 8 harder, because a copy
is cheap for everyone. The pillars that stay are fairness, speed to a Game,
and feel. Those come from people playing, not from code.
