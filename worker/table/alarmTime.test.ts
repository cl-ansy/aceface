import type { GameState } from "@aceface/engine";
import { describe, expect, test } from "vitest";

import { nextAlarmAt, VACANT_MS } from "./alarmTime.ts";
import type { RetryTimes, TableKind } from "./alarmTime.ts";
import type { OutboxItem } from "./outboxItems.ts";
import { RETRY_MS } from "./retries.ts";
import type { TableSession } from "./tableSessions.ts";
import type { TableRecord } from "./tableStorage.ts";

const NOW = 1_800_000_000_000;
const SOON = NOW + 1000;
const LATER = NOW + 2000;

const PERMANENT: TableKind = { isPermanent: true, hasSeatCount: false };
/** One a player made. */
const MADE: TableKind = { isPermanent: false, hasSeatCount: true };
const IN_LOBBY: TableKind = { isPermanent: false, hasSeatCount: false };

const NO_RETRIES: RetryTimes = {
  refundAt: null,
  timerRetryAt: null,
  cleanupRetryAt: 0,
  seatReportRetryAt: null,
};

const STATE: GameState<number> = {
  seq: 0,
  rules: {},
  round: null,
  nextDeadline: null,
};

/** With nothing due but the cleanup, a day from NOW. */
const RECORD: TableRecord<GameState<number>, number> = {
  instanceId: "table",
  state: STATE,
  tableSessions: [],
  pendingSit: null,
  outbox: [],
  vacatedAt: NOW,
  reportedSeats: 0,
  standing: "open",
};

const TABLE_SESSION: TableSession<number> = {
  ref: "a",
  seat: 3,
  userId: "ann",
  status: "seated",
  owedCents: 0,
  markerKeys: [],
};

function withDeadline(at: number): TableRecord<GameState<number>, number> {
  return { ...RECORD, state: { ...STATE, nextDeadline: { id: 1, at } } };
}

function unsentItem(dueAt: number): OutboxItem {
  return {
    entry: {
      kind: "round",
      ref: `round-${dueAt}`,
      tableId: "main",
      endedAtSeconds: 0,
      summary: null,
      players: [],
    },
    attempts: 1,
    dueAt,
  };
}

describe("the game's deadline", () => {
  test("is when the alarm runs", () => {
    expect(nextAlarmAt(withDeadline(SOON), NO_RETRIES, PERMANENT, NOW)).toBe(
      SOON,
    );
  });

  test("waits for its retry when that's later", () => {
    const retryTimes = { ...NO_RETRIES, timerRetryAt: LATER };

    expect(nextAlarmAt(withDeadline(SOON), retryTimes, PERMANENT, NOW)).toBe(
      LATER,
    );
  });

  test("isn't brought forward by an earlier retry", () => {
    const retryTimes = { ...NO_RETRIES, timerRetryAt: SOON };

    expect(nextAlarmAt(withDeadline(LATER), retryTimes, PERMANENT, NOW)).toBe(
      LATER,
    );
  });
});

test("a pending sit is due at its refund", () => {
  const record = {
    ...RECORD,
    pendingSit: { ref: "a", seat: 3, userId: "ann" },
  };
  const retryTimes = { ...NO_RETRIES, refundAt: SOON };

  expect(nextAlarmAt(record, retryTimes, PERMANENT, NOW)).toBe(SOON);
});

describe("the cleanup", () => {
  test("is due a day after the table was vacated", () => {
    const vacatedAt = NOW - 5000;

    expect(nextAlarmAt({ ...RECORD, vacatedAt }, NO_RETRIES, MADE, NOW)).toBe(
      vacatedAt + VACANT_MS,
    );
  });

  test("waits for its retry when that's later", () => {
    const vacatedAt = NOW - VACANT_MS;
    const retryTimes = { ...NO_RETRIES, cleanupRetryAt: SOON };

    expect(nextAlarmAt({ ...RECORD, vacatedAt }, retryTimes, MADE, NOW)).toBe(
      SOON,
    );
  });

  test("is a day from now while someone is connected", () => {
    expect(
      nextAlarmAt({ ...RECORD, vacatedAt: null }, NO_RETRIES, MADE, NOW),
    ).toBe(NOW + VACANT_MS);
  });

  test.each(["paused", "closed"] as const)(
    "never comes while the table is %s",
    (standing) => {
      const record = { ...RECORD, standing };

      expect(nextAlarmAt(record, NO_RETRIES, IN_LOBBY, NOW)).toBeNull();
    },
  );
});

test("a closing table looks again RETRY_MS from now", () => {
  const record = { ...RECORD, standing: "closing" } as const;

  expect(nextAlarmAt(record, NO_RETRIES, IN_LOBBY, NOW)).toBe(NOW + RETRY_MS);
});

describe("a seat count Postgres doesn't have", () => {
  const record = { ...RECORD, tableSessions: [TABLE_SESSION] };

  test("is sent again at its retry", () => {
    const retryTimes = { ...NO_RETRIES, seatReportRetryAt: SOON };

    expect(nextAlarmAt(record, retryTimes, MADE, NOW)).toBe(SOON);
  });

  test("is sent RETRY_MS from now before it has a retry", () => {
    expect(nextAlarmAt(record, NO_RETRIES, MADE, NOW)).toBe(NOW + RETRY_MS);
  });

  test("isn't reported for a permanent table", () => {
    const retryTimes = { ...NO_RETRIES, seatReportRetryAt: SOON };

    expect(nextAlarmAt(record, retryTimes, PERMANENT, NOW)).toBeNull();
  });

  test("isn't reported for a lobby's table, which has only its cleanup", () => {
    const retryTimes = { ...NO_RETRIES, seatReportRetryAt: SOON };

    expect(nextAlarmAt(record, retryTimes, IN_LOBBY, NOW)).toBe(
      NOW + VACANT_MS,
    );
  });
});

test("an outbox is due at its earliest item", () => {
  const record = { ...RECORD, outbox: [unsentItem(LATER), unsentItem(SOON)] };

  expect(nextAlarmAt(record, NO_RETRIES, PERMANENT, NOW)).toBe(SOON);
});

test("a permanent table with nothing due has no alarm", () => {
  expect(nextAlarmAt(RECORD, NO_RETRIES, PERMANENT, NOW)).toBeNull();
});

test("the earliest of several reasons wins", () => {
  const record = {
    ...withDeadline(NOW + 5000),
    pendingSit: { ref: "a", seat: 3, userId: "ann" },
    tableSessions: [TABLE_SESSION],
    outbox: [unsentItem(SOON)],
  };
  const retryTimes = {
    ...NO_RETRIES,
    refundAt: NOW + 4000,
    seatReportRetryAt: NOW + 3000,
  };

  expect(nextAlarmAt(record, retryTimes, MADE, NOW)).toBe(SOON);
});
