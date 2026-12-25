import { createStore } from "jotai";
import { afterEach, beforeEach, vi } from "vitest";

import { redactEvent, viewFor } from "@aceface/engine/blackjack";
import type {
  Hand,
  SeatNumber,
  ServerRejectReason,
  TableIntent,
} from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import type { Wallet } from "@/connection/TableConnection";
import { fakeConnection } from "@/connection/testing/fakeConnection";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import { bindTableConnection } from "@/state/bindTableConnection";
import { countdownAtom } from "@/state/blackjackAtoms";

export const YOU = 3;
export const BALANCE_CENTS = 100_000;
export const BET_CENTS = 1000;
export const DEBT_CENTS = 200_000;
// Longer than any one motion, and shorter than two.
export const HALFWAY_MS = 200;
export const LANDED_MS = 60_000;
export const STEP_MS = 100;
// Long enough for a bet or a stand to land, and well inside any window.
export const LANDED_SOON_MS = 3000;

// Seat 3 gets 10-9 and seat 5 gets 10-8, against the dealer's 7 and 10.
export const NINETEEN_AND_EIGHTEEN: Hand = ["ST", "HT", "D7", "S9", "H8", "CT"];
// Seat 3 gets 10-6 and seat 5 gets 10-8, against the dealer's 7 and 10.
export const SIXTEEN_AND_EIGHTEEN: Hand = ["ST", "HT", "D7", "S6", "H8", "CT"];
// Seat 3 gets 5-6 and seat 5 gets 10-8, against the dealer's 7 and 10.
export const ELEVEN_AND_EIGHTEEN: Hand = [
  "H5",
  "HT",
  "D7",
  "D6",
  "H8",
  "CT",
  "H2",
];

export function bet(seat: SeatNumber): TableIntent {
  return { type: "bet", seat, amountCents: BET_CENTS };
}

/**
 * A server's table with these players. What you send goes nowhere: the test
 * says when the table answers, and what everyone else does.
 */
export function sharedTable({
  seats,
  you = YOU,
  shoeTop = NINETEEN_AND_EIGHTEEN,
  balanceCents = BALANCE_CENTS,
  isPaid = true,
  hasTimeLimits = true,
}: {
  seats: ReadonlyArray<SeatNumber>;
  /** Null to watch with no seat. */
  you?: SeatNumber | null;
  shoeTop?: Hand;
  balanceCents?: number;
  /** Whether your wallet is reported from the start. */
  isPaid?: boolean;
  hasTimeLimits?: boolean;
}) {
  let state = seatedTable(seats, { shoeTop, balanceCents });
  let yourSeat = you;
  const link = fakeConnection({ hasTimeLimits });
  const { connection, broadcast } = link;
  const store = createStore();
  const timeline = createTimeline({ onWake: () => undefined });
  const unbind = bindTableConnection(store, connection, timeline);

  const view = () => viewFor(state, yourSeat === null ? [] : [yourSeat]);
  /** Carries out an intent, giving its events. */
  const carryOut = (intent: TableIntent) => {
    const { state: after, events } = applied(
      state,
      intent,
      Math.max(Date.now(), state.round?.opensAt ?? 0),
    );
    state = after;
    if (yourSeat !== null && state.seats[yourSeat] === undefined) {
      yourSeat = null;
    }
    return events;
  };
  const expiry = (): TableIntent => {
    const deadlineId = state.nextDeadline?.id;
    if (deadlineId === undefined) {
      throw new Error("No timer is open");
    }
    return { type: "timerExpired", deadlineId };
  };
  const table = {
    store,
    connection,
    timeline,
    unbind,
    /** Sends what these intents lead to, one update each. */
    play(...intents: ReadonlyArray<TableIntent>) {
      for (const intent of intents) {
        const events = carryOut(intent);
        broadcast({
          kind: "update",
          view: view(),
          events: events.map(redactEvent),
        });
      }
    },
    /** Carries out an intent while your link is down. */
    playUnheard: carryOut,
    /** Runs out the table's open timer. */
    expire: () => table.play(expiry()),
    /** Runs it out while your link is down. */
    expireUnheard: () => carryOut(expiry()),
    /** Seats someone else while your link is down. */
    seatOther: (seat: SeatNumber) =>
      carryOut({ type: "join", seat, balanceCents }),
    /** Carries out your sit. */
    seatYou(seat: SeatNumber) {
      yourSeat = seat;
      table.play({ type: "join", seat, balanceCents });
    },
    refuse: (reason: ServerRejectReason = "wrongPhase") =>
      broadcast({ kind: "rejected", reason }),
    snapshot: () => broadcast({ kind: "snapshot", view: view() }),
    report(
      balance: number,
      {
        debtCents = 0,
        isBankruptToday = false,
        tableId = null,
      }: Partial<Wallet> = {},
    ) {
      link.report({
        balanceCents: balance,
        debtCents,
        isBankruptToday,
        tableId,
      });
    },
    status: link.status,
    /** Shows everything without motion from here on. */
    landAtOnce: () =>
      timeline.setInstant("reducedMotion", true, performance.now()),
    /** Lets the scene play for this long. */
    wait(ms: number) {
      vi.advanceTimersByTime(ms);
      timeline.advance(performance.now());
    },
  };
  table.snapshot();
  if (isPaid) {
    table.report(you === null ? balanceCents : 0);
  }
  return table;
}

export const flushMicrotasks = () => Promise.resolve();

/** Your turn has started, with a full window ahead. */
export function yourTurn({ shoeTop }: { shoeTop?: Hand } = {}) {
  const table = sharedTable({ seats: [YOU, 5], shoeTop });
  table.play(bet(YOU), bet(5));
  let waitedMs = 0;
  while (table.store.get(countdownAtom) === null && waitedMs < LANDED_MS) {
    table.wait(STEP_MS);
    waitedMs += STEP_MS;
  }
  return table;
}

export function fakeClock(): void {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "Date", "performance"],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });
}
