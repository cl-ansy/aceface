import type { GameState } from "@aceface/engine";

import { withClient } from "../postgres.ts";
import { areSeatsReported } from "./alarmTime.ts";
import { retryDelay } from "./retries.ts";
import { seatedTableSessions } from "./tableSessions.ts";
import { saveSeatsTaken } from "./tableCodes.ts";
import type { TableCore } from "./tableStorage.ts";

export type SeatReports = {
  readonly reportSeats: () => Promise<void>;
  /** When a seat count Postgres hasn't taken is sent again, or null. */
  readonly retryAt: () => number | null;
  /** Whether the alarm is to send one now. Its time is over then. */
  readonly takeDue: () => boolean;
};

export function createSeatReports(
  {
    name,
    currentRecord,
    save,
    isRemoved,
    logError,
  }: TableCore<GameState<number>, number, "reportedSeats">,
  hasSeatCount: boolean,
): SeatReports {
  let isReporting = false;
  /** Tries since Postgres last took the seat count. */
  let attempts = 0;
  let retryAt: number | null = null;

  /**
   * Has the lobby hear how many are seated, one write at a time, so counts land
   * in order. Its count is unknown from before each write until its answer,
   * since one that fails can have landed. It can also land later, over a newer
   * count, which then stays until the next sit, leave or cleanup.
   */
  async function reportSeats(): Promise<void> {
    if (isReporting) {
      return;
    }
    isReporting = true;
    try {
      while (!areSeatsReported(currentRecord(), hasSeatCount)) {
        const reportedSeats = seatedTableSessions(
          currentRecord().tableSessions,
        ).length;
        retryAt = Date.now() + retryDelay(attempts);
        attempts += 1;
        save({ reportedSeats: null });
        await withClient((client) =>
          saveSeatsTaken(client, name, reportedSeats),
        );
        if (isRemoved()) {
          return;
        }
        attempts = 0;
        retryAt = null;
        save({ reportedSeats });
      }
    } catch (error) {
      logError("seatsUnreported", error);
    } finally {
      isReporting = false;
    }
  }

  return {
    reportSeats,
    retryAt: () => retryAt,
    takeDue() {
      const isDue = Date.now() >= (retryAt ?? 0);
      if (isDue) {
        retryAt = null;
      }
      return isDue;
    },
  };
}
