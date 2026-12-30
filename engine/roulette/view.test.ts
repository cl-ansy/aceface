import { describe, expect, it } from "vitest";

import { SPIN_MS } from "./rules.ts";
import {
  after,
  landingOn,
  seatedTable,
  START_BALANCE_CENTS,
  timedOut,
} from "./testing/tables.ts";
import { viewFor } from "./view.ts";

const RED = { red: 1000 };
const betting = after(seatedTable([1, 2]), [
  { type: "setBets", seat: 1, bets: RED },
]);

describe("viewFor", () => {
  it("keeps balance ids inside the engine", () => {
    const sent = JSON.stringify(viewFor(betting, [1]));

    expect(sent).not.toMatch(/"balance(Id|s)"/);
  });

  it("gives a spectator no part of their own", () => {
    expect(viewFor(betting, []).you).toBeNull();
  });

  it("shows everyone every seat's bets", () => {
    expect(viewFor(betting, []).seats[1]).toEqual({
      balanceCents: START_BALANCE_CENTS - 1000,
      bets: RED,
      isReady: false,
    });
  });

  it("shows when the open window ends", () => {
    expect(viewFor(betting, []).deadline).toEqual({
      timer: "betting",
      at: betting.nextDeadline?.at,
    });
  });

  it("keeps the idle timer to the host", () => {
    expect(viewFor(seatedTable([1]), []).deadline).toBeNull();
  });

  it("shows a spectator the past numbers", () => {
    const { state } = timedOut(betting, { randomInt: landingOn("0") });

    expect(viewFor(state, []).pastPockets).toEqual(["0"]);
  });

  it("shows when the last spin's ball lands", () => {
    const now = 1_000_000;
    const { state } = timedOut(betting, { now, randomInt: landingOn("0") });

    expect(viewFor(state, []).ballLandsAt).toBe(now + SPIN_MS);
  });

  it("lists a seat's legal actions", () => {
    expect(viewFor(betting, [2]).you?.seats).toMatchObject([
      { seat: 2, actions: ["ready", "leave"] },
    ]);
  });

  it("offers no ready before anyone has bet", () => {
    expect(viewFor(seatedTable([1]), [1]).you?.seats).toMatchObject([
      { seat: 1, actions: ["leave"] },
    ]);
  });

  it("gives a player the bets to repeat", () => {
    const { state } = timedOut(betting, { randomInt: landingOn("0") });

    expect(viewFor(state, [1]).you?.seats[0]?.lastBets).toEqual(RED);
  });

  it("shows nobody else the bets to repeat", () => {
    const { state } = timedOut(betting, { randomInt: landingOn("0") });

    expect(viewFor(state, [2]).seats[1]).not.toHaveProperty("lastBets");
  });
});
