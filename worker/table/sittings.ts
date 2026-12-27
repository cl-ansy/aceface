import type { WalletChange } from "@aceface/engine";

/** One player's time in a seat, from the buy-in to the last of their money. */
export type Sitting<Seat extends number> = {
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
  readonly sitting: Sitting<Seat>;
  readonly kind: "earlyCashOut" | "cashOut";
  readonly cents: number;
};

/**
 * The sittings after an intent's events, oldest first, and what they pay. A
 * player who leaves is paid what's in the seat at once, and a hand still in
 * the round is paid when the round ends, even when that's nothing.
 */
export function sittingsAfter<Seat extends number>(
  before: ReadonlyArray<Sitting<Seat>>,
  changes: ReadonlyArray<WalletChange<Seat>>,
  departedSeats: ReadonlyArray<Seat>,
): {
  readonly sittings: ReadonlyArray<Sitting<Seat>>;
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
    credited = credited.map((sitting) =>
      sitting === paid
        ? {
            ...sitting,
            status: "settling",
            owedCents: sitting.owedCents + cents,
          }
        : sitting,
    );
  }

  const payments: Array<Payment<Seat>> = [];
  const sittings: Array<Sitting<Seat>> = [];
  for (const sitting of credited) {
    const hasHand =
      departedSeats.includes(sitting.seat) &&
      firstAt(credited, sitting.seat, "settling") === sitting;
    const hasJustLeft = isSeatedIn(before, sitting.ref);
    const isPaid = sitting.status === "settling" && (!hasHand || hasJustLeft);
    if (isPaid) {
      payments.push({
        sitting,
        kind: hasHand ? "earlyCashOut" : "cashOut",
        cents: sitting.owedCents,
      });
    }
    sittings.push(
      isPaid
        ? { ...sitting, status: hasHand ? "settling" : "owed", owedCents: 0 }
        : sitting,
    );
  }
  return { sittings, payments };
}

/** Whoever sat down or left between the two. */
export function movedPlayers<Seat extends number>(
  before: ReadonlyArray<Sitting<Seat>>,
  after: ReadonlyArray<Sitting<Seat>>,
): ReadonlySet<string> {
  return new Set(
    [...before, ...after].flatMap(({ ref, userId }) =>
      isSeatedIn(before, ref) === isSeatedIn(after, ref) ? [] : [userId],
    ),
  );
}

/**
 * The sitting that held the seat when bets locked: the first to leave it since, or whoever
 * is still there. A player who sat there later has no hand in the round.
 */
export function sittingInRound<Seat extends number>(
  sittings: ReadonlyArray<Sitting<Seat>>,
  seat: Seat,
): Sitting<Seat> {
  const sitting =
    firstAt(sittings, seat, "settling") ?? firstAt(sittings, seat, "seated");
  if (sitting === undefined) {
    throw new Error(`Seat ${seat} played a round and has no player`);
  }
  return sitting;
}

export function seatsOf<Seat extends number>(
  sittings: ReadonlyArray<Sitting<Seat>>,
  userId: string,
): ReadonlyArray<Seat> {
  return sittings.flatMap((sitting) =>
    sitting.userId === userId && sitting.status === "seated"
      ? [sitting.seat]
      : [],
  );
}

export function seatedSittings<Seat extends number>(
  sittings: ReadonlyArray<Sitting<Seat>>,
): ReadonlyArray<Sitting<Seat>> {
  return sittings.filter(({ status }) => status === "seated");
}

/** The sitting itself, not a copy, while the player is still in the seat. */
export function findSeated<Seat extends number>(
  sittings: ReadonlyArray<Sitting<Seat>>,
  { ref, userId }: Pick<Sitting<Seat>, "ref" | "userId">,
): Sitting<Seat> | undefined {
  return sittings.find(
    (held) =>
      held.ref === ref && held.userId === userId && held.status === "seated",
  );
}

export function isSeatTaken(
  sittings: ReadonlyArray<Sitting<number>>,
  seat: number,
): boolean {
  return firstAt(sittings, seat, "seated") !== undefined;
}

/** Whether the player holds a seat or has a hand still in the round. */
export function isPlaying(
  sittings: ReadonlyArray<Sitting<number>>,
  userId: string,
): boolean {
  return sittings.some(
    (sitting) => sitting.userId === userId && sitting.status !== "owed",
  );
}

/** Whether the player left with a hand still in the round. */
export function isSettling(
  sittings: ReadonlyArray<Sitting<number>>,
  userId: string,
): boolean {
  return sittings.some(
    (sitting) => sitting.userId === userId && sitting.status === "settling",
  );
}

/** Whether money from the player's last sitting is still on its way to their wallet. */
export function isOwed(
  sittings: ReadonlyArray<Sitting<number>>,
  userId: string,
): boolean {
  return sittings.some(
    (sitting) => sitting.userId === userId && sitting.status === "owed",
  );
}

/** Whether the player left and their `cashOut` isn't in Postgres yet. */
export function hasLeftUnpaid(
  sittings: ReadonlyArray<Sitting<number>>,
  userId: string,
): boolean {
  return sittings.some(
    (sitting) => sitting.userId === userId && sitting.status !== "seated",
  );
}

function isSeatedIn(
  sittings: ReadonlyArray<Sitting<number>>,
  ref: string,
): boolean {
  return sittings.some(
    (sitting) => sitting.ref === ref && sitting.status === "seated",
  );
}

function firstAt<Seat extends number>(
  sittings: ReadonlyArray<Sitting<Seat>>,
  seat: Seat,
  status: Sitting<Seat>["status"],
): Sitting<Seat> | undefined {
  return sittings.find(
    (sitting) => sitting.seat === seat && sitting.status === status,
  );
}
