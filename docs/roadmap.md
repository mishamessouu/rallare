# Roadmap

Each milestone ends with something we can run. Issues carry the detail.

## M1: The rules run (no graphics)

- Engine: setup, the three turn actions, the final round, scoring.
- The US map with about 30 cities, its routes, and its destination tickets.
- A random bot and a bot-game test in CI.
- Done when: four bots finish 1,000 seeded games with no illegal action and
  no crash.

## M2: Play online with a plain board

- Room server with rooms, seats, join links, and bots in empty seats.
- A plain 2D client that shows the player view and sends actions.
- Done when: four people finish one game online in four browsers.

## M3: The 3D board

- The chosen look and stack, with the full US map.
- Claim animations, hover, camera, and the hand of cards.
- Done when: the M2 game plays on the 3D board at 60 fps on a normal laptop.

## M4: v1

- Polish, sounds, reconnects, end-of-game screen, deploy on Cloudflare.
- Done when: the four of us play a full evening without a bug that stops a game.
