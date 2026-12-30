import type { WalletChange } from "@aceface/engine";

/** One player's time in a seat, from the buy-in to the last of their money. */
export type TableSession<Seat extends number> = {
  readonly ref: string;
  readonly seat: Seat;
  readonly userId: string;
  /** `settling` once they've left with a hand still in the round, and `owed` from their `cashOut` until Postgres has it. */
  readonly status: "seated" | "settling" | "owed";
  /** What the hands they left have paid so far, for their `cashOut`. */
  readonly owedCents: number;
  /** The markers lent here, so a request that arrives twice lends once. */
  readonly markerKeys: ReadonlyArray<string>;
};

/** Money for a player who has left. The `cashOut` is always their last. */
export type Payment<Seat extends number> = {
  readonly tableSession: TableSession<Seat>;
  readonly kind: "earlyCashOut" | "cashOut";
  readonly cents: number;
};

/**
 * The table sessions after an intent's events, oldest first, and what they pay. A
 * player who leaves is paid what's in the seat at once, and a hand still in
 * the round is paid when the round ends, even when that's nothing.
 */
export function tableSessionsAfter<Seat extends number>(
  before: ReadonlyArray<TableSession<Seat>>,
  changes: ReadonlyArray<WalletChange<Seat>>,
  departedSeats: ReadonlyArray<Seat>,
): {
  readonly tableSessions: ReadonlyArray<TableSession<Seat>>;
  readonly payments: ReadonlyArray<Payment<Seat>>;
} {
  let credited = before;
  for (const { kind, seat, cents } of changes) {
    if (kind === "buyIn") {
      continue;
    }
    const paid = firstAt(
      credited,
      seat,
      kind === "cashOut" ? "seated" : "settling",
    );
    if (paid === undefined) {
      throw new Error(`Seat ${seat} has a ${kind} and no player for it`);
    }
    credited = credited.map((tableSession) =>
      tableSession === paid
        ? {
            ...tableSession,
            status: "settling",
            owedCents: tableSession.owedCents + cents,
          }
        : tableSession,
    );
  }

  const payments: Array<Payment<Seat>> = [];
  const tableSessions: Array<TableSession<Seat>> = [];
  for (const tableSession of credited) {
    const hasHand =
      departedSeats.includes(tableSession.seat) &&
      firstAt(credited, tableSession.seat, "settling") === tableSession;
    const hasJustLeft = isSeatedIn(before, tableSession.ref);
    const isPaid =
      tableSession.status === "settling" && (!hasHand || hasJustLeft);
    if (isPaid) {
      payments.push({
        tableSession,
        kind: hasHand ? "earlyCashOut" : "cashOut",
        cents: tableSession.owedCents,
      });
    }
    tableSessions.push(
      isPaid
        ? {
            ...tableSession,
            status: hasHand ? "settling" : "owed",
            owedCents: 0,
          }
        : tableSession,
    );
  }
  return { tableSessions, payments };
}

/** Whoever sat down or left between the two. */
export function movedPlayers<Seat extends number>(
  before: ReadonlyArray<TableSession<Seat>>,
  after: ReadonlyArray<TableSession<Seat>>,
): ReadonlySet<string> {
  return new Set(
    [...before, ...after].flatMap(({ ref, userId }) =>
      isSeatedIn(before, ref) === isSeatedIn(after, ref) ? [] : [userId],
    ),
  );
}

/**
 * The table session that held the seat when bets locked: the first to leave it since, or whoever
 * is still there. A player who sat there later has no hand in the round.
 */
export function tableSessionInRound<Seat extends number>(
  tableSessions: ReadonlyArray<TableSession<Seat>>,
  seat: Seat,
): TableSession<Seat> {
  const tableSession =
    firstAt(tableSessions, seat, "settling") ??
    firstAt(tableSessions, seat, "seated");
  if (tableSession === undefined) {
    throw new Error(`Seat ${seat} played a round and has no player`);
  }
  return tableSession;
}

export function seatsOf<Seat extends number>(
  tableSessions: ReadonlyArray<TableSession<Seat>>,
  userId: string,
): ReadonlyArray<Seat> {
  return tableSessions.flatMap((tableSession) =>
    tableSession.userId === userId && tableSession.status === "seated"
      ? [tableSession.seat]
      : [],
  );
}

export function seatedTableSessions<Seat extends number>(
  tableSessions: ReadonlyArray<TableSession<Seat>>,
): ReadonlyArray<TableSession<Seat>> {
  return tableSessions.filter(({ status }) => status === "seated");
}

/** The table session itself, not a copy, while the player is still in the seat. */
export function findSeated<Seat extends number>(
  tableSessions: ReadonlyArray<TableSession<Seat>>,
  { ref, userId }: Pick<TableSession<Seat>, "ref" | "userId">,
): TableSession<Seat> | undefined {
  return tableSessions.find(
    (held) =>
      held.ref === ref && held.userId === userId && held.status === "seated",
  );
}

export function isSeatTaken(
  tableSessions: ReadonlyArray<TableSession<number>>,
  seat: number,
): boolean {
  return firstAt(tableSessions, seat, "seated") !== undefined;
}

/** Whether the player holds a seat or has a hand still in the round. */
export function isPlaying(
  tableSessions: ReadonlyArray<TableSession<number>>,
  userId: string,
): boolean {
  return tableSessions.some(
    (tableSession) =>
      tableSession.userId === userId && tableSession.status !== "owed",
  );
}

/** Whether the player left with a hand still in the round. */
export function isSettling(
  tableSessions: ReadonlyArray<TableSession<number>>,
  userId: string,
): boolean {
  return tableSessions.some(
    (tableSession) =>
      tableSession.userId === userId && tableSession.status === "settling",
  );
}

/** Whether money from the player's last table session is still on its way to their wallet. */
export function isOwed(
  tableSessions: ReadonlyArray<TableSession<number>>,
  userId: string,
): boolean {
  return tableSessions.some(
    (tableSession) =>
      tableSession.userId === userId && tableSession.status === "owed",
  );
}

/** Whether the player left and their `cashOut` isn't in Postgres yet. */
export function hasLeftUnpaid(
  tableSessions: ReadonlyArray<TableSession<number>>,
  userId: string,
): boolean {
  return tableSessions.some(
    (tableSession) =>
      tableSession.userId === userId && tableSession.status !== "seated",
  );
}

function isSeatedIn(
  tableSessions: ReadonlyArray<TableSession<number>>,
  ref: string,
): boolean {
  return tableSessions.some(
    (tableSession) =>
      tableSession.ref === ref && tableSession.status === "seated",
  );
}

function firstAt<Seat extends number>(
  tableSessions: ReadonlyArray<TableSession<Seat>>,
  seat: Seat,
  status: TableSession<Seat>["status"],
): TableSession<Seat> | undefined {
  return tableSessions.find(
    (tableSession) =>
      tableSession.seat === seat && tableSession.status === status,
  );
}
