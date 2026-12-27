# Room server protocol

How a client talks to the Room server. The types are in
[`src/protocol.ts`](src/protocol.ts); this file says what the messages mean
and when they are sent. The Rooms words are in [`GLOSSARY.md`](GLOSSARY.md),
the Rules words in
[`packages/engine/GLOSSARY.md`](../../packages/engine/GLOSSARY.md). The one
client that speaks it is `apps/client/src/room.ts`.

## HTTP

One address serves everything. The Worker answers under `/rooms`. Every other
address is a file of the built client, or a page address, which gets
`index.html`. A missing file (an address with a dot in it) is a 404.

| Request | Answer |
|---------|--------|
| `POST /rooms` with `{ "name": "Ada" }` | `201 { "code": "KXMRT", "token": "…" }`: a new Room in its Lobby. The token is the Guest token of its first Guest, the Host. |
| `GET /rooms/{code}/connection` | Opens a Connection (a WebSocket) to the Room. |

An error has the body `{ "error": "…" }`: `badName` (400), `busy` (429 or 503:
try again in a minute), `notFound` (404), or `serverError` (500).

A Room code is five capital letters with no `I`, `L`, or `O`, so it is easy to
read aloud. The server accepts it in lower case too. The Join link is
`/r/{code}` on the same address.

## The Connection

Every message is one JSON object with a `type`. A client message is at most
1024 characters. The first one must be `hello`, once.

To keep a Connection alive, send exactly `{"type":"ping"}` at any time. The
answer is exactly `{"type":"pong"}`, and the Room does not wake up for it.

### Client to server

| Message | Who, when | What happens |
|---------|-----------|--------------|
| `hello`, `token?` | First, once | With a known Guest token, the same Guest is back in their Seat (Reconnect). Without one, this is a person who has not joined. |
| `join`, `name` | Not joined, in the Lobby, or after a Game when no Player is connected | A new Guest in the next free Seat, with the first free colour. After a Game this takes the Room back to the Lobby, like `again`. |
| `name`, `name` | A Guest, in the Lobby | A new name. |
| `color`, `color` | A Guest, in the Lobby | A new colour from `colors`, if nobody has it. |
| `ready`, `ready` | A Guest, in the Lobby | Ready or not. The Host is always Ready. |
| `remove`, `seat` | The Host, in the Lobby | Removes the Guest with this Guest id. |
| `leave` | A Guest, not while a Game runs | Leaves the Room for good. |
| `start` | The Host, in the Lobby | Starts the Game when 2 to 4 Guests are there and all are Ready. A Guest who is away is not Ready until they are back. |
| `action`, `action` | A Player, in a running Game | One Action, for example `{ "type": "drawDeck" }`. The Rules decide. |
| `again` | A Guest, after the Game, or in a running Game while another Player is away | Everybody is back in the Lobby with the same Seats, and nobody but the Host is Ready. A running Game is lost. |
| `check` | Anybody, after `hello` | The Room closes every Connection that has been silent for 150 seconds. There is no answer of its own: if somebody turns out to be away, everybody hears it. The page sends it when nothing has come for a minute. |

A name is 1 to 20 characters after cleaning: runs of white space become one
space, and control characters go. It must have something visible in it.

### Server to client

| Message | Sent to | When |
|---------|---------|------|
| `welcome`, `protocol` | The sender | The answer to `hello`. If `protocol` is not the version the page knows, the page loads itself again. |
| `joined`, `token` | The sender | The answer to `join`. Keep the Guest token: it is the only way back to the Seat. |
| `lobby` + `LobbyState` | Everybody | After every change in the Lobby. `you` is `null` for a person who has not joined. They get it after a Game too, while no Player is connected. |
| `game` + `GameMessage` | Each Player their own | After every accepted Action, and when somebody's Connection comes or goes. |
| `gone`, `reason` | See below | This browser is not in the Room. |
| `lobbyError`, `code` | The sender | A Lobby request was refused. Nothing changed. |
| `error`, `code` | The sender | An Action was refused: a Rule error code, `noSeat`, or `badMessage`. Nothing changed. |

`lobby` and `game` always hold the whole picture. A client draws the last one
it got, and never has to add up changes.

A `game` message has the Player's own `view`; every Action they may send now
in `legal`; on their Turn, in `why`, the reason for each Route they cannot
claim; the last 30 Game events in `log`; the `seats` with who is connected;
the number of `turns`; and after the end the Final score in `final`.

The reasons in `gone`:

- `playing`: a Game runs, or its Players are still at the Final score, and
  this person has no Seat in it. The Connection stays open, and `lobby`
  follows when they may join. It can come again after every change in the Game.
- `noRoom`: there is no Room with this Room code, or it has expired.
- `removed`, `left`: the Host removed this Guest, or they left. Their Guest
  token no longer works.

After the last three the server closes the Connection. If the server fails,
it closes the sender's Connection; the client connects again and gets the
last saved picture.

## Hidden information

- A hand, Destination tickets and legal Actions go only to their own Player.
- Game events are public. A Train card from the Deck is `"hidden"` in them,
  for the Player who drew it too: they see it in their own `view`.
- A Guest token goes only to its own Guest, once.
- The Seed is never sent.

## The Host, and Guests who are away

The Host is the earliest-joined Guest who is connected. If the Host closes
their browser, the next Guest is Host until they come back, so a Lobby never
waits for a Host who is gone.

A Guest whose Connection closes keeps their Seat. In the Lobby the Host can
remove them. In a running Game the Game waits for them: nobody plays their
Turn, and nobody can take their Seat.

When a Player has been away for a minute, the page of every other Player
offers to end the Game (`again`). The page counts the minute; the server only
checks that somebody is away.

A laptop that sleeps never closes its Connection. Its pings stop, and `check`
finds it: its Guest is shown as away after three to four minutes at most.

A Guest may have more than one tab open. They are connected while one is.

## Limits

- For each IP address: 20 new Rooms and 120 new Connections a minute.
- For each Room: 24 Connections. One more closes a Connection of somebody who
  has not joined, so strangers cannot lock the Guests out.
- For each Connection: 300 messages in 10 seconds. More closes it.
- A Room is deleted, with everything in it, 7 to 8 days after the last change.

## The Game record

The server stores a Game record with each Room (pillar 1): the full setup
input (Seed, Map, Seats in order), the rules version, and every accepted
Action in order with the Player who took it. Replaying it through the Rules
gives the same Game. It is not sent to clients in v1, and Play again starts a
new one.

## Not in v1

Bots, a Turn timer, a Seat taken over when its Guest is gone, spectators, and
chat.
