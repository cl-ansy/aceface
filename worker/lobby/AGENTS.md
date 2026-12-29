# worker/lobby

The public lobbies: a Durable Object for each, how a player is placed in one, and the list of them in Postgres. Read `../AGENTS.md` too, which has the rules for the whole Worker. `../table/lobby.ts` is the older list behind `GET /api/lobby`, and has nothing to do with these.

- Opening the socket is the placing. `lobbySocket.ts` has Postgres pick a lobby and offers the player to its object, up to `MAX_OFFERS` times. Only the object knows if there's room, so it keeps the cap, and the counts in Postgres only steer. They're too high right after a placing that didn't arrive, and too low when a report lands over one that's on its way.
- `lobbies.ts`: every statement on `lobbies` and `lobby_visits`. Previews share those rows and each has objects of its own, so each names `deploymentId()`. A code of another deployment is like one that's closed. `placeInLobby` and `closeLobby` take one lock per deployment, so neither can be in a caller's transaction.
- `lobbyConfig.ts`: which tables every lobby has, and the numbers. A lobby reads the list each time, so a table added there is in open lobbies once their objects run the new code. One taken out takes nobody new and shows as closing until nobody is seated. Tables are numbered within their game, so it's always the game's highest number that goes.
- `lobbyObject.ts`: `LobbyObject`. It holds a hibernating socket for each tab, under the same limits as a table's.
  - It sends the whole lobby each time and never a change to it, so a message that's lost is put right by the next.
  - A page is shown names and never a user id. A player whose name isn't read yet is left out until it is, so the first message after the object wakes can list nobody, and the full one follows once Postgres answers.
  - `#refresh` is the one way to tell the pages and Postgres anything. One runs at a time and goes round again for what changed meanwhile. Whatever can leave Postgres with a count that isn't the lobby's sets `#reported` to null first, or the refresh takes it as told.
  - The alarm is always set while anything's stored, and set again before the alarm does anything that can fail. A socket can go without a close, as in a deploy, so it counts again every `LOOK_AGAIN_MS`.
  - It closes after `EMPTY_MS` with nobody here and none of its tables in use. `closeLobby` gets the time that long ago and never when the lobby emptied, or one whose last visitor never arrived would stay for good. The last lobby with free seats never closes. A lobby opened ahead of need has no object until someone is sent there, so it has no log line and can't close itself yet.
  - A lobby with no row in Postgres closes its sockets with `closed` and deletes what it has, and the pages are placed again as they connect.
- What a table tells is in `../table/lobbyReports.ts` and `../table/tableSummaries.ts`. A telling isn't stored at the table, so the lobby's alarm asks again wherever it last heard of someone seated.
- Its log lines have the lobby's code. They never have a name.
