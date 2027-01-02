import type { GameState } from "@aceface/engine";

import { RETRY_MS } from "./retries.ts";
import { seatedTableSessions } from "./tableSessions.ts";
import type { TableRecord } from "./tableStorage.ts";

/** How long a table is kept after its last socket closes. */
export const VACANT_MS = 24 * 60 * 60 * 1000;

/** What the table keeps in memory about when to try again. */
export type RetryTimes = {
  readonly refundAt: number | null;
  readonly timerRetryAt: number | null;
  readonly cleanupRetryAt: number;
  readonly seatReportRetryAt: number | null;
};

type AlarmRecord = TableRecord<GameState<number>, number>;

export type TableKind = {
  /** Whether it's kept however long nobody comes. */
  readonly isPermanent: boolean;
  /** Whether Postgres has a row with how many are seated, which is only for a table a player made. */
  readonly hasSeatCount: boolean;
};

export function areSeatsReported(
  record: AlarmRecord,
  hasSeatCount: boolean,
): boolean {
  return (
    !hasSeatCount ||
    record.reportedSeats === seatedTableSessions(record.tableSessions).length
  );
}

/** The earliest time the table has something to do, or null when it has nothing. */
export function nextAlarmAt(
  record: AlarmRecord,
  { refundAt, timerRetryAt, cleanupRetryAt, seatReportRetryAt }: RetryTimes,
  { isPermanent, hasSeatCount }: TableKind,
  now: number,
): number | null {
  const deadline = record.state.nextDeadline;
  // Null for a table that's kept, as one that isn't open is, or it would start again open. With someone here it's a day from now, as a look at whether they still are.
  const cleanupAt =
    isPermanent || record.standing !== "open"
      ? null
      : Math.max((record.vacatedAt ?? now) + VACANT_MS, cleanupRetryAt);
  const times = [
    deadline === null ? null : Math.max(deadline.at, timerRetryAt ?? 0),
    refundAt,
    cleanupAt,
    record.standing === "closing" ? now + RETRY_MS : null,
    areSeatsReported(record, hasSeatCount)
      ? null
      : (seatReportRetryAt ?? now + RETRY_MS),
    ...record.outbox.map(({ dueAt }) => dueAt),
  ].filter((time) => time !== null);
  return times.length === 0 ? null : Math.min(...times);
}
