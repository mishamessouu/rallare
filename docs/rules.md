# Rules of v1

The classic route-building rules, written in our own words. We play these
first, learn what is fun, and add our own twists later. Numbers marked
*(tunable)* live in the engine's config, not in code.

## Setup

- Two to four players. Each player gets **45 train pieces** *(tunable)*.
- The deck has **12 train cards of each of 8 colours** (red, orange, yellow,
  green, blue, purple, black, white) and **14 wild cards** *(tunable)*.
  Shuffle it with the Game's secret Seed.
- Deal **4 train cards** to each player.
- Turn **5 cards** face up to make the market.
- Deal **3 destination tickets** to each player. Each player keeps at least
  **2** of them and returns the rest to the bottom of the ticket pile.
  Players choose at the same time, before the first turn.
- A random player starts. Play goes clockwise in seat order.

## A turn

On your turn, do exactly one of these three things.

### 1. Draw train cards

Take two cards, one at a time. Each card comes from the market or from the
top of the deck.

- If you take a **wild card from the market**, that is your whole draw. You
  get no second card.
- You may not take a wild card from the market as your second card.
- A wild card from the top of the deck counts as a normal draw.
- After you take a market card, refill the market from the deck at once.
- If the market ever shows **3 or more wild cards**, discard all five and
  deal five new ones. Repeat if it happens again. Stop when the cards left
  in the deck, the discard pile, and the market cannot make a market with
  fewer wild cards.
- When the deck runs out, shuffle the discard pile into a new deck.
  If both are empty, you can only take from the market.

### 2. Claim a route

Pay train cards equal to the route's length and put one of your train pieces
on each slot.

- The cards must all be the **route's colour**. Wild cards count as any colour.
- A **grey route** takes cards of any one colour, all the same.
- You need at least as many train pieces as the route's length.
- Paid cards go to the discard pile.
- You score the route at once:

| Route length | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| Points | 1 | 2 | 4 | 7 | 10 | 15 |

**Double routes:** one player may never claim both routes of a pair. In a game
with 2 or 3 players, only one route of each pair can be claimed. When one is
taken, the other closes.

### 3. Draw destination tickets

Draw **3** tickets from the ticket pile. Keep at least **1**. Return the rest
to the bottom of the pile. If fewer than 3 are left, draw what is there.

## End of the game

- When a player ends a turn with **2 or fewer** train pieces, the final round
  starts. Every player, including that one, gets **one more turn**.
- Then the game ends and scoring happens.

## Final scoring

1. Route points are already counted.
2. Each destination ticket: **add** its points if your own claimed routes
   form a continuous path between its two cities. **Subtract** its points if
   they do not.
3. **Longest line:** the player with the longest continuous path of their own
   routes gets **10 points** *(tunable)*. Count route lengths. A path may pass
   through a city more than once but may use each route only once. Ties: every
   tied player gets the bonus.
4. Highest score wins. Tie: most completed tickets wins. Still tied: the
   longest line holder wins. Still tied: shared win.

## Cases these rules leave open

The engine needs an answer for each of these. We picked the smallest safe one.

- **Starting tickets:** Players choose in any order. Returned tickets go to
  the bottom of the pile in the order the Players chose. Then the random
  first player from setup takes the first turn.
- **Returned tickets** keep the order in which they were drawn.
- **Too few tickets to keep the minimum:** if you drew fewer tickets than you
  must keep, you keep all of them.
- **Empty ticket pile:** you cannot draw destination tickets.
- **Drawn tickets come first:** after you draw destination tickets, you must
  choose which to keep before you do anything else.
- **When the deck runs out:** the discard pile is shuffled into a new deck
  when the next card is needed, not before.
- **No second card:** if after your first card the deck, the discard pile,
  and every non-wild market card are gone, your turn ends with one card.
- **The market after a claim.** If the market has fewer than 5 cards
  because the deck and the discard pile were empty, it fills up from the
  cards paid for the next claimed route. If it shows 3 or more wild cards
  that could not be avoided before, it resets as soon as the paid cards
  make a market with fewer wild cards possible.
- **No routes, no bonus:** if no player holds a route at the end, nobody
  gets the longest line bonus.
- **Nothing you can do:** if at the start of your turn you cannot draw a
  card, draw tickets, or claim any route, your turn is skipped. In the final
  round, a skipped turn is your last turn. If no player can do anything,
  the game ends at once and scoring happens. This rule came with rules
  version 2. Game records of version 1 still replay; see
  `packages/engine/src/rules.ts`.
- **The final round starts once.** A second player who runs low in the final
  round does not start it again.

## Not in v1

Stations, ferries, tunnels, and other expansions. Our own twists come after we
have played v1.
