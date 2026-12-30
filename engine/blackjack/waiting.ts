import { emit, vacateSeat } from "./draft.ts";
import type { Context } from "./draft.ts";
import { IDLE_TABLE_MS, SEAT_NUMBERS } from "./rules.ts";

/** Betting opens again, and what was sent for the last window is late. */
export function reopenBetting(context: Context): void {
  context.state.bettingSeq = context.state.seq;
  waitForFirstBet(context);
}

/** The table waits for a first bet, for only so long while anyone holds a seat. */
export function waitForFirstBet({ state, now }: Context): void {
  state.phase = "waiting";
  state.nextDeadline =
    Object.keys(state.seats).length === 0
      ? null
      : { id: state.seq, timer: "idle", at: now + IDLE_TABLE_MS };
}

export function releaseIdleSeats(context: Context): void {
  const { state } = context;
  for (const seat of SEAT_NUMBERS) {
    if (!state.seats[seat]) {
      continue;
    }
    const balanceCents = vacateSeat(state, seat);
    emit(context, { type: "seatReleased", seat, balanceCents });
  }
  state.nextDeadline = null;
}
