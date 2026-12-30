import { describe, expect, it } from "vitest";

import { reduce } from "./reducer.ts";
import type { TableState } from "./state.ts";
import { openTime } from "./testing/scenarioRunner.ts";
import {
  applied,
  eventTypes,
  seatedTable,
  START_BALANCE_CENTS,
} from "./testing/tables.ts";
import { viewFor } from "./view.ts";

const BET_START = 1_000_000;
const BET_CENTS = 1000;

// Seats 1 and 2 hold 19 and 17 against a dealer ace with a 7 in the hole.
const SHOE_TOP = ["ST", "S8", "HA", "S9", "C9", "D7"] as const;

function inInsuranceWindow(): TableState {
  let state = seatedTable([1, 2], { shoeTop: SHOE_TOP });
  for (const seat of [1, 2] as const) {
    state = applied(
      state,
      { type: "bet", seat, amountCents: BET_CENTS },
      BET_START,
    ).state;
  }
  return state;
}

describe("the insurance window", () => {
  it("opens with an insurance deadline", () => {
    expect(inInsuranceWindow().nextDeadline?.timer).toBe("insurance");
  });

  it("ignores its timer once every seat has answered", () => {
    const state = inInsuranceWindow();
    const staleId = state.nextDeadline?.id ?? -1;
    let closed = applied(state, {
      type: "insurance",
      seat: 1,
      take: false,
    }).state;
    closed = applied(closed, { type: "insurance", seat: 2, take: false }).state;

    const result = applied(closed, {
      type: "timerExpired",
      deadlineId: staleId,
    });

    expect(result).toEqual({ kind: "applied", state: closed, events: [] });
  });

  it("takes an insurance bet out of the balance when it's placed", () => {
    const { state } = applied(inInsuranceWindow(), {
      type: "insurance",
      seat: 1,
      take: true,
    });

    expect(viewFor(state, []).seats[1]?.balanceCents).toBe(
      START_BALANCE_CENTS - BET_CENTS - BET_CENTS / 2,
    );
  });

  it("leaves out a seat whose balance can't cover half its bet", () => {
    let state = applied(seatedTable([1], { shoeTop: SHOE_TOP }), {
      type: "join",
      seat: 2,
      balanceCents: BET_CENTS,
    }).state;
    state = applied(state, {
      type: "bet",
      seat: 1,
      amountCents: BET_CENTS,
    }).state;

    const { events } = applied(state, {
      type: "bet",
      seat: 2,
      amountCents: BET_CENTS,
    });

    expect(
      events.find((event) => event.type === "insuranceOffered"),
    ).toMatchObject({ offers: [{ seat: 1, kind: "insurance" }] });
  });

  it("includes a seat whose balance is exactly half its bet", () => {
    const state = seatedTable([1], {
      shoeTop: ["ST", "HA", "S9", "D7"],
      balanceCents: 1500,
    });

    const { events } = applied(state, {
      type: "bet",
      seat: 1,
      amountCents: 1000,
    });

    expect(
      events.find((event) => event.type === "insuranceOffered"),
    ).toMatchObject({ offers: [{ seat: 1, kind: "insurance" }] });
  });

  it("closes once the other seats answer when a seat leaves", () => {
    const state = applied(inInsuranceWindow(), {
      type: "leave",
      seat: 2,
    }).state;

    const { events } = applied(state, {
      type: "insurance",
      seat: 1,
      take: false,
    });

    expect(eventTypes(events)[0]).toBe("insuranceClosed");
  });

  it("refuses the departed player's offer to whoever takes their seat", () => {
    let state = applied(inInsuranceWindow(), { type: "leave", seat: 2 }).state;
    state = applied(state, {
      type: "join",
      seat: 2,
      balanceCents: START_BALANCE_CENTS,
    }).state;

    const result = reduce(
      state,
      { type: "insurance", seat: 2, take: true },
      openTime(state),
    );

    expect(result).toEqual({ kind: "rejected", reason: "notYourTurn" });
  });

  it("refuses even money from a seat offered insurance", () => {
    const state = inInsuranceWindow();

    const result = reduce(
      state,
      { type: "evenMoney", seat: 1, take: true },
      openTime(state),
    );

    expect(result).toEqual({ kind: "rejected", reason: "notAllowed" });
  });
});
