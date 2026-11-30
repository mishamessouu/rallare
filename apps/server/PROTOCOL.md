# Room server protocol

How a client talks to the Room server. The types are in
[`src/protocol.ts`](src/protocol.ts); this file says what they mean and when
they are sent. Room, Guest, Guest token, Host, Seat, Connection, and the
other Rooms words mean what the Rooms glossary, [`GLOSSARY.md`](GLOSSARY.md),
says. The Rules words (Game, Player, Action, Game event, Player view) follow
[`packages/engine/GLOSSARY.md`](../../packages/engine/GLOSSARY.md).

## HTTP

The server allows requests from any origin. No cookies are used.

| Request | Answer |
|---------|--------|
| `POST /rooms` | `201 { "code": "KXMRT" }`. A new Room, waiting for its Game. |
| `GET /rooms/{code}` | `200 { "code", "status" }`, or `404` if no such Room. |
| `GET /rooms/{code}/connection` | Opens a Connection (a WebSocket) to the Room. `404` if no such Room, `426` without a WebSocket upgrade. |

Any other method on these paths gets `405`. If the server cannot find a free
Room code, `POST /rooms` gets `503`; try again. If the server fails, the answer
is `500`; try again. Every answer that is not a
success has the body `{ "error": "…" }`, a sentence that says why.

A Room code is five capital letters with no `I`, `L`, or `O`, so it is easy to
read aloud. The server accepts it in lower case too. The Join link is the
client's address plus the Room code; the server does not make links.

## The Connection

Every message both ways is one JSON object with a `type`. A client message is
at most 16 KiB. A client message may carry `ref`, a string of at most 64
characters, counted as Unicode code points (`🚂` counts 1, but an emoji
sequence such as a flag counts each code point in it; it may be empty;
`null` counts as no `ref`). If the server answers that message with an
`error`, the error carries the same `ref`. An
error for a message that is too large or binary has no `ref`: the server
cannot read it. The server sends no other answer for success: the `room` or
`update` messages that follow are the answer. Every request gets one of them
or an error.

To keep a Connection alive, a client may send a ping at any time, also before
`hello`. The server answers at once without waking the Room. The text must
be exact, byte for byte: send exactly `{"type":"ping"}` (no spaces, no `ref`),
and the answer is exactly `{"type":"pong"}`. Any other text is a normal
message.

The first client message on a Connection must be `hello`. Anything else
first gets the error `helloFirst`. Keep the Guest token from `welcome` (for
example in `localStorage`) and send it in the next `hello`.

### Client to server

| Message | When | What happens |
|---------|------|--------------|
| `{ "type": "hello", "name": "Ada", "token"?: "…" }` | First, once per Connection | With a known Guest token: the same Guest comes back, with their Seat. Before the Game starts they take the new name. After the start the server ignores the name and keeps the old one. Without a token, with `null` or `""`, or with an unknown one: a new Guest. The answer is `welcome`. Then everybody gets `room`, the new Connection too. If a Game exists and the Guest has a Seat, they also get an `update`. |
| `{ "type": "sit", "seat": 2 }` | Before the Game starts | Sit in an empty Seat (0 to 3). If you already sit, you change Seats. If you already sit there, nothing changes and only you get `room`. |
| `{ "type": "leaveSeat" }` | Before the Game starts | Stand up. You stay in the Room without a Seat. |
| `{ "type": "clearSeat", "seat": 3 }` | Before the Game starts, Host only | Empty the Seat of a Guest who is not connected. That Guest leaves the Room. |
| `{ "type": "start" }` | Before the Game starts, Host only | Start the Game with 2 to 4 seated Guests. |
| `{ "type": "action", "action": { … } }` | Game running, Guests in a Seat only | One Action, for example `{ "type": "drawDeck" }`. The Action types are `Action` in `packages/engine/src/types.ts`. |

A name is 1 to 24 characters after cleaning: the server turns each run of
spaces, tabs, or new lines into one space, removes control characters and
bidi control characters, and trims. It keeps zero-width joiners, so joined
emoji and Persian names stay whole. A name must have at least one
letter, number, symbol, or punctuation mark. A Room holds at most 12 Guests.

### Server to client

| Message | Sent to | When |
|---------|---------|------|
| `{ "type": "welcome", "protocol": 1, "guestId", "token", "room", "map" }` | The Connection that said `hello` | Answer to `hello`. Keep the Guest token. `map` is the Room's `GameMap`; it never changes. |
| `{ "type": "room", "room" }` | Everybody in the Room | After every change to Guests, Seats, Host, or status. `room` is a `RoomInfo`. |
| `{ "type": "update", "events", "view"?, "legal"? }` | Each Guest in the Room | After every accepted Action, one for each Guest. See below. |
| `{ "type": "error", "code", "message", "ref"?, "rule"? }` | Only the Connection that sent the message | The message was malformed or not allowed now. Nothing changed. `rule` comes with `illegalAction`, always. |
| `{"type":"pong"}` | The Connection that sent `{"type":"ping"}` | The answer to a ping. |

`protocol` is the version of this protocol. It changes when a message changes
in a way an old client cannot read. Check it, and ask the person to reload if
it is not the version the client knows.

An `update` has the Game `events` of one Action, as the receiver may see them.
The update of a Guest in a Seat also has their own `view` (their
`PlayerView`) and `legal`, the list of Actions they may send now: always the
two together. `legal` is empty when they may not act now. A Guest without a
Seat gets only `events`, and no update when an Action has no Game events
they may see.
At the start of a Game, and after `hello` while a Game exists (running or
ended), a Guest in a Seat gets an `update` with no events, their Player view,
and their legal Actions. A client needs no rules: draw the Player view, and
offer only the Actions in `legal`.

`RoomInfo` has:

- `code` and `status`: `waiting` (before the Game starts), `playing`, or `ended`.
- `hostId`: the Host's Guest id, or `null` when nobody is connected.
- `seats`: four Seats. Each has its `index` (0 to 3), its Player `color`, its
  `playerId` (the Rules' id for its Player), and its `guestId`: the Guest who
  sits there, or `null`.
- `guests`: each Guest's `id`, `name`, `connected`, and `seat`. Find the name
  of a Guest in a Seat here.
- `scores`: the Final scores (`FinalScore[]`) when the status is `ended`,
  otherwise `null`. A Guest who comes back after the end finds them in
  `welcome`.

Use `seats[].playerId` to find the Seat of a Player view, a Game event, or a score.

### Hidden information

- A `view` and `legal` go only to the Guest in that Seat. A Guest without a
  Seat gets neither.
- A Train card drawn from the Deck is `"hidden"` in the Game events for
  everybody, the Player who drew it too. That Player sees the card in their
  own `view`, in their hand. Rooms sends only the declared public fields
  of known Game events; extra fields and unknown event types are omitted
  (ADR-0001).
- A Guest token goes only to its own Guest, in `welcome`.
- The Game record stays on the server (see below).

### Guests who leave

A Guest may have more than one Connection, for example two browser tabs.
`connected` is `true` while at least one of them is open; closing one tab
changes nothing while another is still open.

A Guest in a Seat whose last Connection closes stays in the Room and keeps
their Seat. `connected` becomes `false`. They Reconnect with their Guest token.

A Guest without a Seat whose last Connection closes leaves the Room. They are
no longer in `guests`, and their Guest token stops working: a `hello` with it
makes a new Guest.

A Guest without a Seat who reloads the page also leaves for a moment, so they
come back as a new Guest, the latest to join. If they were Host, they can lose
the Host role. Sit down first to keep it.

If a Guest in a Seat does not come back before the Game starts, the Host can
send `clearSeat` for their Seat. They leave the Room. In a running Game, the
Game waits for them: nobody plays their Turn, and nobody can take their Seat.

### Errors

| Code | Meaning |
|------|---------|
| `badMessage` | Not JSON, too large, an unknown type, a missing field, or a second `hello`. |
| `helloFirst` | The Connection sent something before `hello`. |
| `badName` | The name is empty or too long after cleaning, or has nothing visible. Never for a returning Player after the start: the name is ignored then. |
| `roomFull` | The Room already holds 12 Guests. |
| `badSeat` | For `clearSeat`: the Seat is empty, or its Guest is connected. |
| `seatTaken` | The Seat is not empty. |
| `notSeated` | You have no Seat (for `leaveSeat` or `action`). |
| `notHost` | Only the Host may do this. |
| `wrongStatus` | Not allowed in this status, for example `sit` while a Game runs. |
| `tooFewSeated` | `start` with fewer than 2 seated Guests. |
| `illegalAction` | The Rules refused the Action. `rule` is the Rule error code (`RuleErrorCode` in `packages/engine/src/types.ts`), for example `notYourTurn`; the Board translates it. `message` is English for logs. |
| `serverError` | A bug in the server or the Rules. Nothing changed. Please report it. |

## The Game record

The server stores a Game record with each Room (pillar 1): the full setup
input (Seed, Map, Seats in order, rule overrides), the rules version, and
every accepted Action in order with the Player who took it.
Replaying it through the Rules gives the same Game. It is not sent to clients
in v1.

## A Game, step by step

1. Ada's client calls `POST /rooms` and gets `KXMRT`. It opens
   `/rooms/KXMRT/connection` and sends `hello`. It gets `welcome` with the
   Map. Ada is Host.
2. Bo opens the Join link, and Bo's client sends `hello`. Bo gets `welcome`.
   Everybody gets `room`.
3. Ada and Bo send `sit`. Ada sends `start`.
4. Everybody gets `room` with status `playing`. Then Ada and Bo each get an
   `update` with no events, their own Player view, and their legal Actions.
5. Bo sends an `action`. Everybody gets one `update`: Ada and Bo with their
   own Player view and legal Actions, a Guest without a Seat with only the
   Game events.
6. Bo's Connection drops. Everybody gets `room` with Bo `connected: false`.
   Bo's client Reconnects: it sends `hello` with Bo's Guest token, and gets
   `welcome` and an `update` again. The Game waits for Bo on Bo's Turn.
7. After the updates of the last Action, everybody gets `room` with status
   `ended` and the `scores`.

## Not in v1

Bots, a Turn timer, and a Seat taken over when its Guest is gone: in v1
every Player is a Guest, and the Game waits for a Guest who lost their
Connection. Also not in v1: changing Seats after the start, spectator views,
chat, rate limits, and sending the Game record to clients. Rooms never
expire, and there is no limit on how many Rooms anybody can make.
