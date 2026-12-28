import type { GameState } from "@aceface/engine";

import { RETRY_MS } from "./retries.ts";
import { seatedSittings } from "./sittings.ts";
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

/** The permanent table has no row to report to. */
export function areSeatsReported(
  record: AlarmRecord,
  isPermanent: boolean,
): boolean {
  return (
    isPermanent ||
    record.reportedSeats === seatedSittings(record.sittings).length
  );
}

/** The earliest time the table has something to do, or null when it has nothing. */
export function nextAlarmAt(
  record: AlarmRecord,
  { refundAt, timerRetryAt, cleanupRetryAt, seatReportRetryAt }: RetryTimes,
  isPermanent: boolean,
  now: number,
): number | null {
  const deadline = record.state.nextDeadline;
  // Null for a table that's kept. With someone here it's a day from now, as a look at whether they still are.
  const cleanupAt = isPermanent
    ? null
    : Math.max((record.vacatedAt ?? now) + VACANT_MS, cleanupRetryAt);
  const times = [
    deadline === null ? null : Math.max(deadline.at, timerRetryAt ?? 0),
    refundAt,
    cleanupAt,
    areSeatsReported(record, isPermanent)
      ? null
      : (seatReportRetryAt ?? now + RETRY_MS),
    ...record.outbox.map(({ dueAt }) => dueAt),
  ].filter((time) => time !== null);
  return times.length === 0 ? null : Math.min(...times);
}
