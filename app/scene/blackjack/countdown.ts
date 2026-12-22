import type {
  DeadlineView,
  PublicView,
  SeatNumber,
  TableRules,
} from "@aceface/engine/blackjack";

export type Countdown = {
  readonly timer: DeadlineView["timer"];
  /** When the window ends. It can be more than its length away, until the deal lands. */
  readonly at: number;
  readonly lengthMs: number;
  /** Whether it's you the table is waiting for. */
  readonly isYours: boolean;
};

function windowMs(rules: TableRules, timer: Countdown["timer"]): number {
  switch (timer) {
    case "betting":
      return rules.bettingWindowMs;
    case "insurance":
      return rules.insuranceWindowMs;
    case "turn":
      return rules.turnTimeoutMs;
  }
}

/** Whether the open window runs out on the player at this seat. */
function isWaitingFor(
  { seats, round }: PublicView,
  timer: Countdown["timer"],
  seat: SeatNumber,
): boolean {
  if (timer === "betting") {
    const you = seats[seat];
    return you !== undefined && you.betCents === null && !you.satOut;
  }
  if (round === null) {
    return false;
  }
  return timer === "turn"
    ? round.hands.some((hand) => hand.seat === seat && hand.status === "acting")
    : round.insurance.some(
        (offer) => offer.seat === seat && offer.answer === "pending",
      );
}

/** The window open in this view, for the player at `seat`, or for one watching with none. */
export function openCountdown(
  view: PublicView,
  seat: SeatNumber | null,
): Countdown | null {
  const { deadline, rules } = view;
  if (deadline === null) {
    return null;
  }
  const { timer, at } = deadline;
  return {
    timer,
    at,
    lengthMs: windowMs(rules, timer),
    isYours: seat !== null && isWaitingFor(view, timer, seat),
  };
}

/** What a screen reader says when your time is running out. */
export function timeWarningText(
  timer: Countdown["timer"],
  seconds: number,
): string {
  const left = `${seconds} ${seconds === 1 ? "second" : "seconds"} left`;
  switch (timer) {
    case "betting":
      return `${left} to bet.`;
    case "insurance":
      return `${left} to answer.`;
    case "turn":
      return `${left} to play your hand.`;
  }
}
