import type { WalletChange } from "@aceface/engine";

/** One player's time in a seat, from the buy-in to the last of their money. */
export type Sitting<Seat extends number> = {
  readonly ref: string;
  readonly seat: Seat;
  readonly userId: string;
  /** `settling` once they've left with a hand still in the round, and `owed` once nothing more is to come. */
  readonly status: "seated" | "settling" | "owed";
  /** What the table owes their wallet. */
  readonly owedCents: number;
};

/**
 * The sittings after an intent's events, oldest first. A settlement goes to
 * whoever held the seat when bets locked, the first to leave it since: a
 * player who sat there later has no hand in the round.
 */
export function sittingsAfter<Seat extends number>(
  sittings: ReadonlyArray<Sitting<Seat>>,
  changes: ReadonlyArray<WalletChange<Seat>>,
  departedSeats: ReadonlyArray<Seat>,
): ReadonlyArray<Sitting<Seat>> {
  let next = sittings;
  for (const { kind, seat, cents } of changes) {
    if (kind === "buyIn") {
      continue;
    }
    const paid = firstAt(
      next,
      seat,
      kind === "cashOut" ? "seated" : "settling",
    );
    if (paid === undefined) {
      throw new Error(`Seat ${seat} has a ${kind} and no player for it`);
    }
    next = next.map((sitting) =>
      sitting === paid
        ? {
            ...sitting,
            status: "settling",
            owedCents: sitting.owedCents + cents,
          }
        : sitting,
    );
  }
  const left = next;
  return left.map((sitting) =>
    sitting.status === "settling" &&
    !(
      departedSeats.includes(sitting.seat) &&
      firstAt(left, sitting.seat, "settling") === sitting
    )
      ? { ...sitting, status: "owed" }
      : sitting,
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
