# Rooms

How people find each other, sit at a table, stay connected, and send their
moves. Rooms knows that a Game exists, but it knows no rule.

## Language

**Room**:
A place on the server where people meet and play one Game at a time.
_Avoid_: lobby, lobby room, server, match

**Room code**:
The short code that names a Room. A Join link carries it.
_Avoid_: room id, game id, PIN

**Join link**:
The web address a person opens to enter a Room.
_Avoid_: invite, invite link

**Host**:
The earliest-joined Guest who is connected. Normally the Guest who created
the Room; if they are away, the next one. Only the Host clears a Seat and
starts the Game. Guests pick their own Seats.
_Avoid_: admin, owner, creator

**Guest**:
A person in a Room, with a display name and no account.
_Avoid_: user, account, member

**Guest token**:
The secret that brings a Guest back to the same Guest and Seat. Not an
account.
_Avoid_: password, session, login

**Seat**:
One of up to four places at the table. A Guest sits in it. A Seat
becomes a Player when the Game starts.
_Avoid_: slot (Board uses Slot), player (Rules uses Player)

**Connection**:
One open link between a Guest's browser and the Room.
_Avoid_: socket, session

**Reconnect**:
A Guest coming back to the same Seat after a lost Connection.
_Avoid_: rejoin, resume
