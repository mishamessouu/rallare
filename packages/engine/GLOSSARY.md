# Rules

The game itself: its pieces, its turns, what is legal, and how it is scored.
No people, no network, no pictures. Just the game.

## The game

**Game**:
One play from setup to the Final score.
_Avoid_: match, session, round

**Player**:
One of two to four people in a Game, with a player colour.
_Avoid_: user, seat, participant

**Turn**:
One Player's single choice: draw Train cards, claim a Route, or draw
Destination tickets. A Turn takes one or more Actions.
_Avoid_: move, round

**Final round**:
The last Turn for every Player, which starts when one Player's Train
pieces run low.
_Avoid_: last round, endgame

**Action**:
A Player's request to the Rules, for example "claim Route r9 with these
cards". Legal or illegal, never partly applied.
_Avoid_: command, move

**Game event**:
A fact about what just happened in a Game, such as "a Route was claimed".
_Avoid_: message, log entry

**Game state**:
The full truth of one Game, including every hidden card.
_Avoid_: model, store

**Player view**:
The part of the Game state that one Player may see.
_Avoid_: projection, client state

**Seed**:
What starts a Game's randomness. The same Seed and the same Actions give the
same Game. A real Game has a secret Seed of 128 random bits. Tests and the
Tutorial use a small whole number.

## The map

**Map**:
The data for one board: its Cities, Routes, and Destination tickets.
_Avoid_: board, level, world

**City**:
A named point on the Map where Routes meet.
_Avoid_: station, node, town

**Route**:
A link between two Cities with a length from 1 to 6 and a route colour.
_Avoid_: track, edge, connection, line

**Grey route**:
A Route that takes Train cards of any one colour.

**Double route**:
Two parallel Routes between the same two Cities.
_Avoid_: twin route, parallel route

**Map validator**:
The check that a Map is playable data before any Game uses it.
_Avoid_: linter, schema check

**Map problem**:
One named reason why the Map validator does not accept a Map.
_Avoid_: error, warning

## The pieces

**Train card**:
A card with a colour, paid to claim a Route.
_Avoid_: card (alone), resource

**Wild card**:
A Train card that counts as any colour.
_Avoid_: locomotive, joker

**Market**:
The five face-up Train cards that any Player may take.
_Avoid_: face-up row, display

**Deck**:
The face-down pile of Train cards.

**Train piece**:
One of a Player's limited supply of small trains. Claiming a Route uses one
per unit of length.
_Avoid_: train, car, wagon

**Destination ticket**:
A secret goal to connect two Cities with your own claimed Routes. Its
points are added if done and subtracted if not.
_Avoid_: ticket (alone), mission, goal card

## Claiming and scoring

**Claim**:
Paying Train cards to take a Route for the rest of the Game.
_Avoid_: build, buy, capture

**Claimed route**:
A Route that belongs to one Player.

**Longest line**:
The longest continuous path of one Player's Claimed routes, counted in
Route length.
_Avoid_: longest road, longest route

**Final score**:
A Player's total after the Game ends: Route points, Destination ticket
points, and the Longest line bonus.

**Rank**:
A Player's place after the Final score and its tie-breaks. Rank 1 wins.
Players tied on every tie-break share a rank, so a shared win is two or
more Players at rank 1.
_Avoid_: place, position, standing

## Records and errors

**Rule error**:
Why an Action is illegal, as a code the Board translates and an English
message for logs.
_Avoid_: exception, failure, error message

**Game record**:
Everything needed to replay one Game: its setup input (Seed, Map, Seats in
order, rule overrides), the rules version, and every accepted Action in
order with the Player who took it.
_Avoid_: log, history, save
