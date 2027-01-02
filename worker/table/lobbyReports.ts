import type { GameState } from "@aceface/engine";
import { exports } from "cloudflare:workers";

import { parseLobbyTable } from "../../apiContract.ts";
import type { TableTelling } from "../lobby/lobbyView.ts";
import { RETRY_MS } from "./retries.ts";
import { seatedTableSessions } from "./tableSessions.ts";
import type { TableCore } from "./tableStorage.ts";
import type { TableSummary } from "./tableSummaries.ts";

export type LobbyReports = {
  /** Has the table's lobby hear how it is now, unless it has already. */
  readonly tellLobby: () => Promise<void>;
  /** The same, whatever it has heard. */
  readonly tellLobbyAgain: () => Promise<void>;
};

export function createLobbyReports(
  {
    name,
    currentRecord,
    logError,
  }: TableCore<GameState<number>, number, never>,
  currentSummary: () => TableSummary,
): LobbyReports {
  const lobby = parseLobbyTable(name)?.lobby;
  let isTelling = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  /** What the lobby has, as JSON, or null when it may have something else. */
  let told: string | null = null;

  function currentTelling(): TableTelling {
    const { phase, taken } = currentSummary();
    const { standing, tableSessions: held } = currentRecord();
    const tableSessions = seatedTableSessions(held);
    return {
      phase: standing === "paused" ? standing : phase,
      ...(standing === "closing" || standing === "closed"
        ? { closing: standing }
        : null),
      taken: taken.flatMap(({ seat, betCents }) => {
        const tableSession = tableSessions.find(
          (session) => session.seat === seat,
        );
        return tableSession === undefined
          ? []
          : [{ seat, userId: tableSession.userId, betCents }];
      }),
    };
  }

  /** One at a time, so they land in order, and only the newest is told. */
  async function tellLobby(): Promise<void> {
    if (lobby === undefined || isTelling) {
      return;
    }
    isTelling = true;
    // This try takes its place, or each change while the lobby is down would leave one more.
    clearTimeout(retryTimer);
    try {
      for (;;) {
        const telling = currentTelling();
        const text = JSON.stringify(telling);
        if (text === told) {
          return;
        }
        told = null;
        await exports.LobbyObject.getByName(lobby).tableChanged(name, telling);
        told = text;
      }
    } catch (error) {
      logError("lobbyUntold", error);
      // Only in memory. If the object dies, its next socket or the lobby's alarm has it tell.
      retryTimer = setTimeout(() => {
        void tellLobby();
      }, RETRY_MS);
    } finally {
      isTelling = false;
    }
  }

  return {
    tellLobby,
    tellLobbyAgain() {
      told = null;
      return tellLobby();
    },
  };
}
