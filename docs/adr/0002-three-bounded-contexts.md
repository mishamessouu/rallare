# Three bounded contexts: Rules, Rooms, Board

The code splits into three contexts, each with its own glossary: Rules (the game), Rooms (people, Seats, Connections), and Board (the 3D table). The same real thing has a different word in each: a Seat in Rooms becomes a Player in Rules, and a Route in Rules is drawn as a Track with Slots in Board. We keep the words apart on purpose: four people with agents work in parallel, and one word for each concept in each context keeps their code, tests, and issues aligned. Contexts meet only at the seams in `GLOSSARY-MAP.md`.
