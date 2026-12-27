import type { RoundResult } from "@aceface/engine";
import { DatabaseError } from "pg";

import type { GameName } from "../../apiContract.ts";
import { isMovementRefused, recordEntries } from "../money.ts";
import type { LedgerEntry } from "../money.ts";
import { hasCode, withClient } from "../postgres.ts";
import type { Queryable } from "../postgres.ts";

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

/** A round that's over, for its history. What's optional is missing from one stored before Postgres, which won't take it. */
export type RoundEntry = {
  readonly kind: "round";
  /** The table's `instanceId` and the seq the round ended at, with a colon between. */
  readonly ref: string;
  readonly tableId: string;
  readonly endedAtSeconds: number;
  readonly summary: unknown;
  readonly players: ReadonlyArray<{
    readonly seat: number;
    readonly userId: string;
    readonly netCents: number;
    readonly sittingRef?: string;
    readonly wageredCents?: number;
  }>;
  readonly outcome?: string;
  readonly hands?: ReadonlyArray<unknown>;
  readonly shoe?: RoundResult<number>["shoe"];
};

/** What a table has done and Postgres doesn't have yet. */
export type OutboxEntry = LedgerEntry | RoundEntry;

export type OutboxItem = {
  readonly entry: OutboxEntry;
  /** How often it's been sent. */
  readonly attempts: number;
  /** When the alarm sends it again. */
  readonly dueAt: number;
};

export const RETRY_MS = 5000;
export const MAX_RETRY_MS = 300_000;
/** The table's row is capped at 8 MB. A blackjack round is under 6 kB. A roulette one with a bet on every spot at every seat is about 22 kB, and 33 kB with the longest amounts a message has room for. */
export const MAX_UNSENT_ROUNDS = 200;

export function newItem(entry: OutboxEntry, now: number): OutboxItem {
  return { entry, attempts: 0, dueAt: now + RETRY_MS };
}

/** How long to wait for a try before the next, twice as long each time. */
export function retryDelay(attempts: number): number {
  return Math.min(RETRY_MS * 2 ** attempts, MAX_RETRY_MS);
}

/** The item as it's sent once more. */
export function nextAttempt(item: OutboxItem, now: number): OutboxItem {
  return {
    ...item,
    attempts: item.attempts + 1,
    dueAt: now + retryDelay(item.attempts),
  };
}

/** Drops the oldest rounds past the cap, and never money. */
export function capRounds(items: ReadonlyArray<OutboxItem>): {
  readonly kept: ReadonlyArray<OutboxItem>;
  readonly dropped: ReadonlyArray<OutboxItem>;
} {
  const rounds = items.filter(({ entry }) => entry.kind === "round");
  const dropped = rounds.slice(
    0,
    Math.max(0, rounds.length - MAX_UNSENT_ROUNDS),
  );
  return { kept: items.filter((item) => !dropped.includes(item)), dropped };
}

/** Whose wallet an entry changes, or null for a round. */
export function walletOf(entry: OutboxEntry): string | null {
  return entry.kind === "round" ? null : entry.userId;
}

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
    // Only one stored before Postgres has no sitting, and no deploy can add it.
    (entry.kind === "marker" &&
      entry.sittingRef === undefined &&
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
      JSON.stringify(summary),
    ],
  );
}
