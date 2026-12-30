import { DatabaseError } from "pg";

import type { GameName } from "../../apiContract.ts";
import { isMovementRefused, recordEntries } from "../money.ts";
import type { LedgerEntry } from "../money.ts";
import { hasCode, withClient } from "../postgres.ts";
import type { Queryable } from "../postgres.ts";
import { nextSend, owedAfterSend, walletOf } from "./outboxItems.ts";
import type { OutboxEntry, OutboxItem, RoundEntry } from "./outboxItems.ts";
import type { SocketReports } from "./socketReports.ts";
import type { LogDetails } from "./tableLog.ts";
import type { TableCore } from "./tableStorage.ts";

// https://www.postgresql.org/docs/current/errcodes-appendix.html
const NOT_NULL_VIOLATION = "23502";
const FOREIGN_KEY_VIOLATION = "23503";
const CHECK_VIOLATION = "23514";
const INVALID_TEXT = "22P02";

/** What says Postgres will never take a round. One from before Postgres lacks what the history needs, and its players' ids aren't uuids. */
const ROUND_REFUSALS = [
  NOT_NULL_VIOLATION,
  FOREIGN_KEY_VIOLATION,
  CHECK_VIOLATION,
  INVALID_TEXT,
];

/** Rules that can change at a table that exists, so its history leaves them out. */
const TIME_LIMITS: ReadonlySet<string> = new Set([
  "bettingWindowMs",
  "insuranceWindowMs",
  "turnTimeoutMs",
]);

type Failure = { readonly entry: OutboxEntry; readonly error: unknown };

export type SendResult = {
  readonly recorded: ReadonlyArray<OutboxEntry>;
  /** What Postgres will never take, however often it's sent. */
  readonly refused: ReadonlyArray<Failure>;
  /** What to send again. */
  readonly failures: ReadonlyArray<Failure>;
  /** Why the money didn't go in together, or why nothing could be sent, or null. */
  readonly batchError: unknown;
};

/** What a round's table is, which its entry leaves out. */
export type RoundTable = {
  readonly game: GameName;
  readonly rules: unknown;
};

/**
 * Sends what's wanted. What Postgres doesn't take waits for the alarm, which
 * is stored first, and what it never will is dropped.
 */
export function createOutboxSender<Seat extends number>(
  {
    currentRecord,
    save,
    logError,
  }: TableCore<{ readonly rules: unknown }, Seat, "outbox" | "tableSessions">,
  game: GameName,
  {
    reportWallet,
    reportWallets,
    reportElsewhere,
  }: Pick<SocketReports, "reportWallet" | "reportWallets" | "reportElsewhere">,
): (isWanted: (item: OutboxItem) => boolean) => Promise<void> {
  return async (isWanted) => {
    const { state, outbox: before } = currentRecord();
    const { sent, outbox } = nextSend(before, isWanted, Date.now());
    if (sent.length === 0) {
      return;
    }
    save({ outbox });
    const { recorded, refused, failures, batchError } = await sendEntries(
      { game, rules: state.rules },
      sent.map(({ entry }) => entry),
    );
    if (batchError !== null) {
      logError("outboxBatchFailed", batchError, { entries: sent.length });
    }
    for (const { entry, error } of failures) {
      logError("outboxEntryFailed", error, entryDetails(entry));
    }
    for (const { entry, error } of refused) {
      logError("outboxEntryDropped", error, {
        ...entryDetails(entry),
        ...movedCents(entry),
      });
    }
    const done = [...recorded, ...refused.map(({ entry }) => entry)];
    save(owedAfterSend(currentRecord(), done));
    const paid = new Set(done.map(walletOf));
    for (const userId of paid) {
      if (userId !== null) {
        void reportWallet(userId);
      }
    }
    const played = new Set(
      recorded
        .filter(isRound)
        .flatMap(({ players }) => players.map(({ userId }) => userId)),
    );
    // Whoever was paid too hears of both from the one read.
    reportWallets([...played].filter((userId) => !paid.has(userId)));
    for (const entry of recorded) {
      if (entry.kind === "cashOut") {
        reportElsewhere(entry.userId);
      }
    }
  };
}

/** Whose entry it is and which one, for a log line. Never its amounts or a round's cards. */
function entryDetails(entry: OutboxEntry): LogDetails {
  return { user: walletOf(entry), ref: entry.ref, kind: entry.kind };
}

/** What a dropped movement was worth, so it can be put right by hand. */
function movedCents(entry: OutboxEntry): LogDetails {
  return entry.kind === "round"
    ? {}
    : {
        balanceChangeCents: entry.balanceChangeCents,
        debtChangeCents: entry.debtChangeCents,
      };
}

/**
 * Writes entries to Postgres, once each however often they're sent. When the
 * money doesn't all go in together each movement goes alone, so one Postgres
 * won't take yet holds back only the same player's later ones. A `cashOut` that
 * landed before an earlier payment or a marker's debt would say the player has
 * settled up when they haven't. Once Postgres doesn't answer, nothing more is
 * sent, since each would wait on the same dead connection.
 */
export async function sendEntries(
  table: RoundTable,
  entries: ReadonlyArray<OutboxEntry>,
): Promise<SendResult> {
  try {
    return await withClient(async (client) => {
      const money = await sendMoney(client, entries.filter(isMoney));
      if (
        isUnanswered(money.batchError) ||
        money.failures.some(({ error }) => isUnanswered(error))
      ) {
        return money;
      }
      const rounds = await sendOneByOne(entries.filter(isRound), (entry) =>
        saveRound(client, table, entry),
      );
      return {
        recorded: [...money.recorded, ...rounds.recorded],
        refused: [...money.refused, ...rounds.refused],
        failures: [...money.failures, ...rounds.failures],
        batchError: money.batchError,
      };
    });
  } catch (error) {
    return { recorded: [], refused: [], failures: [], batchError: error };
  }
}

async function sendMoney(
  client: Queryable,
  entries: ReadonlyArray<LedgerEntry>,
): Promise<SendResult> {
  if (entries.length === 0) {
    return { recorded: [], refused: [], failures: [], batchError: null };
  }
  try {
    await recordEntries(client, entries);
    return { recorded: entries, refused: [], failures: [], batchError: null };
  } catch (error) {
    if (isUnanswered(error)) {
      return { recorded: [], refused: [], failures: [], batchError: error };
    }
    const alone = await sendOneByOne(entries, (entry) =>
      recordEntries(client, [entry]),
    );
    return { ...alone, batchError: error };
  }
}

async function sendOneByOne<Entry extends OutboxEntry>(
  entries: ReadonlyArray<Entry>,
  send: (entry: Entry) => Promise<void>,
): Promise<Omit<SendResult, "batchError">> {
  const recorded: Array<OutboxEntry> = [];
  const refused: Array<Failure> = [];
  const failures: Array<Failure> = [];
  for (const entry of entries) {
    const userId = walletOf(entry);
    if (
      userId !== null &&
      failures.some((failure) => walletOf(failure.entry) === userId)
    ) {
      continue;
    }
    try {
      await send(entry);
      recorded.push(entry);
    } catch (error) {
      (isEntryRefused(entry, error) ? refused : failures).push({
        entry,
        error,
      });
      if (isUnanswered(error)) {
        break;
      }
    }
  }
  return { recorded, refused, failures };
}

/** Whether a query failed with no word from Postgres, as when it times out or the connection drops. */
function isUnanswered(error: unknown): boolean {
  return error !== null && !(error instanceof DatabaseError);
}

function isEntryRefused(entry: OutboxEntry, error: unknown): boolean {
  if (entry.kind === "round") {
    return ROUND_REFUSALS.some((code) => hasCode(error, code));
  }
  return (
    isMovementRefused(error, entry.userId) ||
    // Only one stored before Postgres has no table session, and no deploy can add it.
    (entry.kind === "marker" &&
      entry.tableSessionId === undefined &&
      hasCode(error, CHECK_VIOLATION))
  );
}

function isRound(entry: OutboxEntry): entry is RoundEntry {
  return entry.kind === "round";
}

function isMoney(entry: OutboxEntry): entry is LedgerEntry {
  return entry.kind !== "round";
}

/** Adds the round to the history. It's no error that an earlier try already has. */
async function saveRound(
  client: Queryable,
  { game, rules }: RoundTable,
  {
    ref,
    tableId,
    endedAtSeconds,
    summary,
    players,
    outcome,
    hands,
    shoe,
  }: RoundEntry,
): Promise<void> {
  const [instanceId, seq] = ref.split(":");
  await client.query(
    "SELECT save_round($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)",
    [
      instanceId,
      tableId,
      game,
      JSON.stringify(rules, (key, value: unknown) =>
        TIME_LIMITS.has(key) ? undefined : value,
      ),
      seq,
      new Date(endedAtSeconds * 1000),
      outcome,
      shoe?.cardsLeft,
      shoe?.hiLoCount,
      JSON.stringify(players),
      JSON.stringify(hands ?? []),
      summary === undefined ? null : JSON.stringify(summary),
    ],
  );
}
