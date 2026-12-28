# Board

What the table looks like and how a person touches it. Board draws a Player
view and turns clicks into Actions. It decides no rule.

## Language

**Look**:
The visual style of the whole Board. The current Look is Claytable.
_Avoid_: theme, skin, style

**Photo**:
The picture of the whole Board, taken once by one fixed camera in Blender,
with its light and shadows but without anything that moves.
_Avoid_: render, background, screenshot

**3D board**:
The Board drawn live in 3D. It turns, and it needs a graphics card.
_Avoid_: WebGL version, full version

**Photo board**:
The Board shown as the Photo, with the trains and lights drawn on it. For a
computer without a good graphics card. It moves and zooms but does not turn.
_Avoid_: 2D mode, fallback, lite version

**Claytable**:
The Look: rounded clay Props on a wooden game board that sits on a table.

**Table**:
The wooden surface under the game board, with spare pieces lying on it.

**Kit**:
The set of Prop recipes that a Look builds everything from.
_Avoid_: asset pack, library

**Prop**:
One decorative 3D object made from the Kit, such as a tree, a mountain, or a
lighthouse. A Prop has no meaning in the Rules.
_Avoid_: asset, model, decoration

**Station**:
The Prop that marks a City on the Board.
_Avoid_: city marker, pin

**Track**:
How the Board draws one Route: a curved path with Slots of equal length.
_Avoid_: route geometry, line

**Slot**:
One space on a Track. A Route of length 4 has a Track with 4 Slots.
_Avoid_: space, cell, segment

**Wagon**:
The 3D piece that fills a Slot when a Route is claimed. Board's picture of a
Train piece.
_Avoid_: car, train

**Landmark**:
The one Prop that makes a City recognisable, such as the lighthouse or the
Ferris wheel. Most Cities have none.
_Avoid_: monument, attraction

**Terrain region**:
A named area of land with its own ground colour and Props, such as the
Rockies or the plains.
_Avoid_: biome, zone

**Claim animation**:
The Wagons dropping into a Track's Slots one by one after a Claim.

**Journey**:
A train that runs along a Player's Claimed routes to celebrate, for example
from one City to the other when a Destination ticket is completed.
_Avoid_: train ride, victory lap

**Colour symbol**:
The shape that goes with each Card colour, on the Card and on the Track,
so colour is never the only sign.
_Avoid_: icon, glyph, marker

**Claim panel**:
The panel that opens when a Player clicks a Lit route. It proposes the
cards to pay, best first, and the Player can choose another payment.
_Avoid_: claim dialog, payment popup

**Ticket flag**:
The small flag in a Player's colour on each Station that one of their
Destination tickets names. Only that Player sees it.
_Avoid_: ticket marker, pin

**Ticket path**:
The way along the Tracks between the two Cities of a Player's Destination
ticket, lit when the Player points at the ticket. It counts the Player's
own Routes as free and goes round Routes other Players hold.
_Avoid_: route line, ticket line

**Message table**:
The one place that holds every word the Board shows, in each language.
_Avoid_: strings file, copy, translations

**Lit route**:
A Route that the current Player can claim now with the Train cards in hand.
_Avoid_: legal route, highlighted route

**Plan**:
The one Route a Player marks to claim next. Only that Player sees it, and
the table says which Train cards are still missing.
_Avoid_: goal, bookmark, target

**Sandbox**:
A development page that shows the real table on a local Game, with no server.
_Avoid_: demo, playground

**Tutorial**:
A short Game on the real Rules, from a fixed Seed, that teaches a first-time
Player every rule by playing it. Each step says what to do and lights up where.
_Avoid_: onboarding, walkthrough, demo

**Tutorial script**:
The Tutorial as data: its Seed and its steps, each with its words, what it
lights up, the Action the learner takes, and checks on the Game state.
_Avoid_: lesson plan, scenario

**Rules card**:
Every rule on one screen, open at any time in a Game. Its numbers come from
the rules config.
_Avoid_: cheat sheet, help page, rulebook
