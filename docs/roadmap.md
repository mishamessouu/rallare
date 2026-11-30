# Roadmap

Each milestone ends with something we can run. Issues carry the detail.

## Scope of v1

- Online Rooms with a Join link. Each Guest uses their own browser.
- Two to four Players, all real people. No Bots in v1. Maybe later.
- Desktop Chrome and Safari only. No phone or tablet layout.
- One Map: the United States, with real Cities and our own Routes.
  More Maps later, for example Scandinavia.
- The classic rules in `docs/rules.md`, with no changes. Our own twists come
  after we have played it.
- No accounts, no ranking, no chat.
- v1 is done when four people play one full Game online on one Map.

## M1: The rules run (no graphics)

- Rules: setup, the three Turn Actions, the Final round, scoring.
- The US Map with about 30 Cities, its Routes, and its Destination tickets.
- A random-play test in CI.
- Done when: the random-play test finishes 1,000 seeded Games with no
  illegal Action and no crash.

## M2: Play online with a plain board

- Room server with Rooms, Seats, and Join links.
- A plain 2D client that shows the Player view and sends Actions.
- Done when: four people finish one game online in four browsers.

## M3: The 3D Board

- Claytable on the chosen engine, with the full US Map.
- Claim animations, hover, camera, and the hand of Train cards.
- Done when: the M2 game plays on the 3D board at 60 fps on a normal laptop.

## M4: v1

- Polish, sounds, reconnects, end-of-game screen, deploy on Cloudflare.
- Done when: the four of us play a full evening without a bug that stops a game.
