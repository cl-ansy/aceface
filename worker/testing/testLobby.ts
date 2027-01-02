import { lobbyTableName } from "../../apiContract.ts";
import { deploymentId } from "../lobby/deployment.ts";
import { withClient } from "../postgres.ts";

export const TEST_LOBBY = "TESTQX";
export const SEATS = 15;

export const LOBBY_BLACKJACK = lobbyTableName({
  lobby: TEST_LOBBY,
  game: "blackjack",
  number: 1,
});
export const LOBBY_ROULETTE = lobbyTableName({
  lobby: TEST_LOBBY,
  game: "roulette",
  number: 1,
});

/** Has Postgres list the lobby whose tables the tests play at, or their sockets are a 404. */
export async function openTestLobby(): Promise<void> {
  await withClient((client) =>
    client.query(
      `INSERT INTO lobbies
         (code, deployment, free_seats, opened_at, last_visit_at)
       VALUES ($1, $2, $3, now(), now())
       ON CONFLICT DO NOTHING`,
      [TEST_LOBBY, deploymentId(), SEATS],
    ),
  );
}
