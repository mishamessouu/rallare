# CONTEXT.md

The glossary. One word for each concept. Use these words in code, docs, issues,
and pull requests. Add a word here before you use a new concept.

| Word | Meaning |
|------|---------|
| **Game** | One match from setup to final scoring. |
| **Room** | A server-side place where players meet, sit, and play one game. Has a short room code and a join link. |
| **Seat** | One of up to four places at the table. A person or a bot sits in a seat. |
| **Player** | Whoever sits in a seat, a person or a bot. Has a player colour. |
| **Bot** | A program that plays a seat by choosing legal actions through the engine. |
| **Map** | A data file with the cities, the routes, and the destination tickets for one board. |
| **City** | A named point on the map where routes meet. |
| **Route** | A link between two cities with a length (1 to 6) and a route colour. |
| **Slot** | One space on a route. A route of length 4 has 4 slots. |
| **Double route** | Two parallel routes between the same two cities. |
| **Grey route** | A route that accepts cards of any one colour. |
| **Claim** | The action of paying cards to take a route and fill its slots with train pieces. A claimed route belongs to one player for the rest of the game. |
| **Train piece** | A small train that fills a slot. Each player has a limited supply. |
| **Train card** | A card with a colour, used to pay for a claim. |
| **Wild card** | A train card that counts as any colour. |
| **Market** | The five face-up train cards that any player may take. |
| **Deck** | The face-down pile of train cards. |
| **Destination ticket** | A secret goal: connect two cities with your own claimed routes. Gives points if done, costs the same points if not done. |
| **Longest line** | The longest continuous path of one player's claimed routes. The holder gets a bonus at the end. |
| **Turn** | One player's single action: draw train cards, claim a route, or draw destination tickets. |
| **Final round** | The last turn for every player, which starts when one player's train supply gets low. |
| **Action** | A typed request from a player to the engine, for example "claim route r9 with these cards". |
| **Game state** | The full truth of a game, held by the server. |
| **Player view** | The part of the game state one player may see. Hides other players' hands and tickets. |
| **Seed** | The number that starts the game's random generator. Same seed and same actions give the same game. |
| **Look** | The visual style of the 3D board. Chosen from prototypes. |
