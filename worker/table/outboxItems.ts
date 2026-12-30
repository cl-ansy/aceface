import type {
  GameEvent,
  GameState,
  RoundResult,
  WalletChange,
} from "@aceface/engine";

import { payoutEntry } from "../ledgerEntries.ts";
import type { LedgerEntry } from "../money.ts";
import { RETRY_MS, retryDelay } from "./retries.ts";
import { tableSessionInRound, tableSessionsAfter } from "./tableSessions.ts";
import type { TableSession } from "./tableSessions.ts";
import type { TableRecord } from "./tableStorage.ts";

/** A round that's over, for its history. One without its details has no `summary` or `hands`. Anything else optional is missing only from one stored before Postgres, which won't take it. */
export type RoundEntry = {
  readonly kind: "round";
  /** The table's `instanceId` and the seq the round ended at, with a colon between. */
  readonly ref: string;
  readonly tableId: string;
  readonly endedAtSeconds: number;
  readonly summary?: unknown;
  readonly players: ReadonlyArray<{
    readonly seat: number;
    readonly userId: string;
    readonly netCents: number;
    readonly tableSessionId?: string;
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

/** The rounds that keep their details. The table's row is capped at 8 MB. A blackjack round is under 6 kB. A roulette one with a bet on every spot at every seat is about 22 kB, and 34 kB with the longest amounts a message has room for. */
export const MAX_WHOLE_ROUNDS = 200;

/** Every round, with its details or without. One without is at most 1.6 kB, so a full outbox of the largest is 7.6 MB. */
export const MAX_UNSENT_ROUNDS = 750;

export function newItem(entry: OutboxEntry, now: number): OutboxItem {
  return { entry, attempts: 0, dueAt: now + RETRY_MS };
}

/** The item as it's sent once more. */
function nextAttempt(item: OutboxItem, now: number): OutboxItem {
  return {
    ...item,
    attempts: item.attempts + 1,
    dueAt: now + retryDelay(item.attempts),
  };
}

/** A round with only what it came to for each player. One that's like that already is the same entry, so a send on its way still counts. */
export function withoutDetails(round: RoundEntry): RoundEntry {
  if (!("summary" in round)) {
    return round;
  }
  const { summary: _summary, hands: _hands, ...rest } = round;
  return rest;
}

/** Takes the details off the oldest rounds past `MAX_WHOLE_ROUNDS`, and drops the oldest past `MAX_UNSENT_ROUNDS`. Never touches money. */
function capRounds(items: ReadonlyArray<OutboxItem>): {
  readonly kept: ReadonlyArray<OutboxItem>;
  readonly dropped: ReadonlyArray<OutboxItem>;
} {
  const rounds = items.filter(({ entry }) => entry.kind === "round");
  const dropped = rounds.slice(0, -MAX_UNSENT_ROUNDS);
  const old = new Set(rounds.slice(0, -MAX_WHOLE_ROUNDS));
  const kept = items.flatMap((item) => {
    if (dropped.includes(item)) {
      return [];
    }
    return item.entry.kind === "round" && old.has(item)
      ? [{ ...item, entry: withoutDetails(item.entry) }]
      : [item];
  });
  return { kept, dropped };
}

/** Whose wallet an entry changes, or null for a round. */
export function walletOf(entry: OutboxEntry): string | null {
  return entry.kind === "round" ? null : entry.userId;
}

/** Whether it's never been sent. */
export function isUnsent({ attempts }: OutboxItem): boolean {
  return attempts === 0;
}

/** What a game says an event did to money. */
type EventReader<Seat extends number, Event> = {
  readonly walletChange: (event: Event) => WalletChange<Seat> | null;
  readonly roundResult: (event: Event) => RoundResult<Seat> | null;
};

/**
 * Who's seated and what Postgres is owed after an intent, with what it pays and
 * the rounds it ended, and the unsent rounds dropped to make room.
 */
export function owedAfterIntent<Seat extends number, Event extends GameEvent>(
  tableId: string,
  {
    instanceId,
    tableSessions: before,
    outbox,
  }: Pick<
    TableRecord<unknown, Seat>,
    "instanceId" | "tableSessions" | "outbox"
  >,
  game: EventReader<Seat, Event>,
  {
    state,
    events,
  }: {
    readonly state: GameState<Seat>;
    readonly events: ReadonlyArray<Event>;
  },
  now: number,
): {
  readonly tableSessions: ReadonlyArray<TableSession<Seat>>;
  readonly outbox: ReadonlyArray<OutboxItem>;
  readonly dropped: ReadonlyArray<OutboxItem>;
} {
  const { tableSessions, payments } = tableSessionsAfter(
    before,
    events.map(game.walletChange).filter((change) => change !== null),
    state.round?.departedSeats ?? [],
  );
  const payouts = payments.map(
    ({ tableSession: { userId, ref }, kind, cents }) =>
      payoutEntry({ userId, tableId, ref }, kind, cents),
  );
  const rounds = events.flatMap((event): ReadonlyArray<RoundEntry> => {
    const result = game.roundResult(event);
    if (result === null) {
      return [];
    }
    return [
      {
        kind: "round",
        ref: `${instanceId}:${event.seq}`,
        tableId,
        endedAtSeconds: Math.floor(now / 1000),
        summary: result.summary,
        players: result.seats.map(({ seat, wageredCents, netCents }) => {
          const { userId, ref } = tableSessionInRound(before, seat);
          return { seat, userId, tableSessionId: ref, wageredCents, netCents };
        }),
        outcome: result.outcome,
        hands: result.hands,
        shoe: result.shoe,
      },
    ];
  });
  const { kept, dropped } = capRounds([
    ...outbox,
    ...[...payouts, ...rounds].map((entry) => newItem(entry, now)),
  ]);
  return { tableSessions, outbox: kept, dropped };
}

/**
 * What to send, which is what's wanted with everything else for the same
 * wallets, since a player's entries land in order. The outbox it gives has
 * them down for their next try.
 */
export function nextSend(
  outbox: ReadonlyArray<OutboxItem>,
  isWanted: (item: OutboxItem) => boolean,
  now: number,
): {
  readonly sent: ReadonlyArray<OutboxItem>;
  readonly outbox: ReadonlyArray<OutboxItem>;
} {
  const wanted = outbox.filter(isWanted);
  const wallets = new Set(wanted.map(({ entry }) => walletOf(entry)));
  const sent = outbox.filter(
    (item) =>
      wanted.includes(item) ||
      (walletOf(item.entry) !== null && wallets.has(walletOf(item.entry))),
  );
  return {
    sent,
    outbox: outbox.map((item) =>
      sent.includes(item) ? nextAttempt(item, now) : item,
    ),
  };
}

/** What's left once Postgres has these entries or never will. A table session goes with its `cashOut`. */
export function owedAfterSend<Seat extends number>(
  {
    tableSessions,
    outbox,
  }: Pick<TableRecord<unknown, Seat>, "tableSessions" | "outbox">,
  done: ReadonlyArray<OutboxEntry>,
): {
  readonly tableSessions: ReadonlyArray<TableSession<Seat>>;
  readonly outbox: ReadonlyArray<OutboxItem>;
} {
  const endedRefs = new Set(
    done.flatMap(({ kind, ref }) => (kind === "cashOut" ? [ref] : [])),
  );
  return {
    tableSessions: tableSessions.filter(({ ref }) => !endedRefs.has(ref)),
    outbox: outbox.filter(({ entry }) => !done.includes(entry)),
  };
}
