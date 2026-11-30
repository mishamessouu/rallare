# Decisions

Each decision has a status: **decided**, **assumed** (we act on it, but it is
open to change), or **open**. Change a decided row only through a pull request
that says why.

| # | Decision | Status | Why |
|---|----------|--------|-----|
| 1 | An original game with classic route-building mechanics, our own name, map, and art. | decided | Mechanics are free to use. Names, art, and maps of existing games are not ours. Same approach as other fan-made board game sites. |
| 2 | Online rooms with a join link. Each player uses their own browser. The server holds the game state. | decided | It is the reason to make a browser game. A server that decides stops cheating and bugs from client edits. |
| 3 | Bots can fill empty seats. | decided | Play with fewer than four people, and run full bot games as tests. |
| 4 | Desktop Chrome and Safari only. No phone or tablet layout in v1. | decided | One target keeps the 3D work in budget. |
| 5 | The look is **claytable**: rounded clay props (trees, mountains, stations, toy wagons) on a physical wooden game board with a visible edge, on a plank table, in warm light with soft shadows. | decided | The team compared six looks and liked the tabletop diorama and clay most. Claytable blends the two. It is easy to make content for: a new prop took 8 lines in 2 files in the prototype. It also had the smallest download of the finalists. Routes must curve so every slot has the same length. |
| 6 | The rendering stack: compare React Three Fiber, Babylon.js, and PlayCanvas with the chosen look. | open | Pick on frame rate, download size, and how well agents work with it. |
| 7 | TypeScript in one npm workspace. The rules are a pure engine package shared by server, client, bots, and tests. | decided | One home for the rules. Bots can play thousands of games without a browser. |
| 8 | Hosting on Cloudflare: Pages for the client, a Durable Object for each room. | assumed | Free for our scale, no server to run, and each room keeps its own state. |
| 9 | v1 uses the classic rules with no changes (`docs/rules.md`). | decided | Learn what is fun before we change it. |
| 10 | The v1 map is the United States with real cities and a route network we design ourselves. More maps later, for example Scandinavia. | decided | Real geography belongs to nobody. Maps are data, so adding one needs no code. |
| 11 | v1 is done when four people can play one full game online on one map. No accounts, ranking, or chat. | decided | A finished small game before a large plan. |
| 12 | Public repo, MIT license for code. | decided | Friends join with no setup. |
| 13 | A task is an issue. Assignment is the claim. One pull request per issue. Another person approves before merge. | decided | Four people with agents need one visible lock and one second pair of eyes. |
| 14 | No accounts in v1. A person picks a name when they join a room. | assumed | Accounts add work and personal data with no gain for a game among friends. |
