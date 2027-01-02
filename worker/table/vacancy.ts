import { withClient } from "../postgres.ts";
import { VACANT_MS } from "./alarmTime.ts";
import { MAX_RETRY_MS } from "./retries.ts";
import { removeTable } from "./tableCodes.ts";
import type { TableCore } from "./tableStorage.ts";

type VacancyHost = {
  readonly hasSockets: () => boolean;
  /** Ends the table: nothing is stored from here on, and all it has stored goes. */
  readonly remove: () => Promise<void>;
};

export type Vacancy = {
  /** Notes whether anyone's left, as a socket opens or closes. */
  readonly socketsChanged: () => void;
  /** When a cleanup that's due is tried again. */
  readonly retryAt: () => number;
  /** Since when nobody has been here, once that's long enough for a cleanup, or null, as it is while the table isn't open. It's tried again later if it fails. */
  readonly takeDue: () => number | null;
  readonly removeIfUnused: (vacatedAt: number) => Promise<void>;
  /** Whether nobody's here and no money is owed to or by anyone. */
  readonly isUnused: () => boolean;
};

/** How long nobody has been at the table, and its end once that's long enough. */
export function createVacancy(
  {
    name,
    currentRecord,
    save,
    logInfo,
    logError,
  }: TableCore<unknown, number, "vacatedAt">,
  isPermanent: boolean,
  { hasSockets, remove }: VacancyHost,
): Vacancy {
  let retryAt = 0;
  let isRemoving = false;

  /** Each alarm calls it too, since a socket can go without a close, as in a deploy. */
  function socketsChanged(): void {
    if (isPermanent) {
      return;
    }
    const before = currentRecord().vacatedAt;
    const vacatedAt = hasSockets() ? null : (before ?? Date.now());
    if (vacatedAt !== before) {
      save({ vacatedAt });
    }
  }

  function isUnused(): boolean {
    const { tableSessions, pendingSit, outbox } = currentRecord();
    return (
      !hasSockets() &&
      tableSessions.length === 0 &&
      pendingSit === null &&
      outbox.length === 0
    );
  }

  /** Deletes a table nobody has come back to, here and in Postgres. A visit is in Postgres before its socket gets here, so Postgres decides. */
  async function removeIfUnused(vacatedAt: number): Promise<void> {
    if (isRemoving || !isUnused()) {
      return;
    }
    isRemoving = true;
    try {
      const isGone = await withClient((client) =>
        removeTable(client, name, vacatedAt),
      );
      // Started again it would be open, so one paused or closed meanwhile stays.
      if (!isUnused() || currentRecord().standing !== "open") {
        return;
      }
      if (isGone) {
        await remove();
        logInfo("removed", {});
      } else {
        save({ vacatedAt: Date.now() });
      }
    } catch (error) {
      logError("removalFailed", error);
    } finally {
      isRemoving = false;
    }
  }

  return {
    socketsChanged,
    retryAt: () => retryAt,
    takeDue() {
      const { standing, vacatedAt } = currentRecord();
      if (
        standing !== "open" ||
        vacatedAt === null ||
        Date.now() < vacatedAt + VACANT_MS
      ) {
        return null;
      }
      retryAt = Date.now() + MAX_RETRY_MS;
      return vacatedAt;
    },
    removeIfUnused,
    isUnused,
  };
}
