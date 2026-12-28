# Rooms

How people find each other, sit at a table, stay connected, and send their
moves. Rooms knows that a Game exists, but it knows no rule.

## Language

**Room**:
A place on the server where people meet and play one Game at a time.
_Avoid_: lobby room, server, match

**Room code**:
The short code that names a Room. A Join link carries it.
_Avoid_: room id, game id, PIN

**Join link**:
The web address a person opens to enter a Room.
_Avoid_: invite, invite link

**Host**:
The earliest-joined Guest who is connected. Normally the Guest who created
the Room; if they are away, the next one. Only the Host removes a Guest and
starts the Game.
_Avoid_: admin, owner, creator

**Guest**:
A person in a Room, with a display name and no account.
_Avoid_: user, account, member

**Guest token**:
The secret that brings a Guest back to the same Guest and Seat. Not an
account.
_Avoid_: password, session, login

**Seat**:
One of up to four places at the table. A Guest who joins gets the next free
one. A Seat becomes a Player when the Game starts.
_Avoid_: slot (Board uses Slot), player (Rules uses Player)

**Connection**:
One open link between a Guest's browser and the Room.
_Avoid_: socket, session

**Reconnect**:
A Guest coming back to the same Seat after a lost Connection.
_Avoid_: rejoin, resume

**Lobby**:
The time in a Room before its Game starts. Guests join, choose their names
and colours, and get Ready. A Room is in the Lobby again after Play
again.
_Avoid_: waiting room, pre-game, lobby room

**Ready**:
A Guest in the Lobby who says they can start. The Host is always Ready. The
Host starts the Game only when every Guest is Ready.
_Avoid_: confirmed, set

**Play again**:
After a Game ends, the same Guests go back to the Lobby of the same Room
for a new Game. When a Player has been away for a minute, another Player may
end the Game early, and everybody goes back the same way.
_Avoid_: rematch, restart, new game
