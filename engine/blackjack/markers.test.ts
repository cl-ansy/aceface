import { describe, expect, it } from "vitest";

import { canTakeMarker, isBroke } from "./markers.ts";
import { applied, seatedTable } from "./testing/tables.ts";
import { viewFor } from "./view.ts";

const MIN_BET_CENTS = 500;
const rules = { minBetCents: MIN_BET_CENTS };

describe("isBroke", () => {
  it("is true a cent under the minimum bet", () => {
    expect(isBroke(MIN_BET_CENTS - 1, rules)).toBe(true);
  });

  it("is false at the minimum bet", () => {
    expect(isBroke(MIN_BET_CENTS, rules)).toBe(false);
  });
});

describe("canTakeMarker", () => {
  it("lets a seat under the minimum bet take one", () => {
    const state = seatedTable([1], { rules, balanceCents: MIN_BET_CENTS - 1 });

    expect(canTakeMarker(state, 1)).toBe(true);
  });

  it("lets a broke seat take one while another seat's bet holds the window open", () => {
    const seated = applied(seatedTable([1], { rules }), {
      type: "join",
      seat: 2,
      balanceCents: 0,
    }).state;
    const betting = applied(seated, {
      type: "bet",
      seat: 1,
      amountCents: MIN_BET_CENTS,
    }).state;

    expect(canTakeMarker(betting, 2)).toBe(true);
  });

  it("refuses a seat that can still make the minimum bet", () => {
    const state = seatedTable([1], { rules, balanceCents: MIN_BET_CENTS });

    expect(canTakeMarker(state, 1)).toBe(false);
  });

  it("refuses a seat with a bet in", () => {
    const state = applied(
      seatedTable([1, 2], { rules, balanceCents: MIN_BET_CENTS }),
      { type: "bet", seat: 1, amountCents: MIN_BET_CENTS },
    ).state;

    expect(canTakeMarker(state, 1)).toBe(false);
  });

  it("refuses a broke seat while a round is in play", () => {
    const seated = applied(seatedTable([1], { rules }), {
      type: "join",
      seat: 2,
      balanceCents: 0,
    }).state;
    const betting = applied(seated, {
      type: "bet",
      seat: 1,
      amountCents: MIN_BET_CENTS,
    }).state;
    const inRound = applied(betting, { type: "sitOut", seat: 2 }).state;

    expect(canTakeMarker(inRound, 2)).toBe(false);
  });

  it("refuses an empty seat", () => {
    expect(canTakeMarker(seatedTable([1], { rules }), 2)).toBe(false);
  });

  it("lets a broke seat take one from its client's view", () => {
    const state = seatedTable([1], { rules, balanceCents: 0 });

    expect(canTakeMarker(viewFor(state, [1]), 1)).toBe(true);
  });

  it("refuses a broke seat from its client's view while a round is in play", () => {
    const seated = applied(seatedTable([1], { rules }), {
      type: "join",
      seat: 2,
      balanceCents: 0,
    }).state;
    const betting = applied(seated, {
      type: "bet",
      seat: 1,
      amountCents: MIN_BET_CENTS,
    }).state;
    const inRound = applied(betting, { type: "sitOut", seat: 2 }).state;

    expect(canTakeMarker(viewFor(inRound, [2]), 2)).toBe(false);
  });
});
