import { describe, expect, it } from "vitest";

import type { TableEvent } from "./events.ts";
import type { TableIntent } from "./intents.ts";
import { applyClientEvent, publicView } from "./project.ts";
import type { PublicView } from "./project.ts";
import type { TableState } from "./state.ts";
import { comparableView } from "./testing/projection.ts";
import { runScenario, startTable } from "./testing/scenarioRunner.ts";
import { loadScenarios } from "./testing/scenarios.ts";
import { applied, seatedTable } from "./testing/tables.ts";
import { redactEvent, viewFor } from "./view.ts";

describe.each(loadScenarios())("the projection over $id", ({ cases }) => {
  it.each(cases)(
    "matches the reducer's view after every step: $variant",
    (scenarioCase) => {
      let projected = publicView(
        viewFor(startTable(scenarioCase), "spectator"),
      );
      let steps = 0;

      runScenario(scenarioCase, ({ state, events }) => {
        projected = events.map(redactEvent).reduce(applyClientEvent, projected);
        steps += 1;

        expect(comparableView(projected), `after step ${steps}`).toStrictEqual(
          comparableView(publicView(viewFor(state, "spectator"))),
        );
      });
    },
  );
});

/** The view after each event of an intent. */
function viewsAfter(
  state: TableState,
  intent: TableIntent,
): ReadonlyArray<PublicView> {
  let view = publicView(viewFor(state, "spectator"));
  return applied(state, intent)
    .events.map(redactEvent)
    .map((event) => (view = applyClientEvent(view, event)));
}

/** The view just after an intent's last event of this type. */
function viewAtLast(
  state: TableState,
  intent: TableIntent,
  type: TableEvent["type"],
): PublicView | undefined {
  const { events } = applied(state, intent);
  return viewsAfter(state, intent)[
    events.findLastIndex((event) => event.type === type)
  ];
}

describe("the projection between an intent's events", () => {
  const BET = { type: "bet", seat: 1, amountCents: 1000 } as const;
  const STAND = { type: "stand", seat: 1 } as const;
  // Seat 1 has 19 against a dealer 7 with a king in the hole.
  const { state: onlyTurn } = applied(
    seatedTable([1], { shoeTop: ["ST", "D7", "S9", "CK"] }),
    BET,
  );

  it("shows a hand's result as it settles", () => {
    const view = viewAtLast(onlyTurn, STAND, "handSettled");

    expect(view?.round?.hands[0]?.settlement).toEqual({
      result: "win",
      netCents: 1000,
    });
  });

  it("moves to the next hand as one stands", () => {
    const table = seatedTable([1, 2], {
      shoeTop: ["ST", "HT", "D7", "S9", "C8", "CK"],
    });
    const { state: betting } = applied(table, BET);
    const { state } = applied(betting, { ...BET, seat: 2 });

    const view = viewAtLast(state, STAND, "handStood");

    expect(view?.round?.hands.map(({ status }) => status)).toEqual([
      "stood",
      "acting",
    ]);
  });

  it("moves to the dealer as the last hand stands", () => {
    const view = viewAtLast(onlyTurn, STAND, "handStood");

    expect(view?.phase).toBe("dealerPlay");
  });

  it("waits for the peek once a ten up is dealt", () => {
    const table = seatedTable([1], { shoeTop: ["ST", "CK", "S9", "D7"] });

    const view = viewAtLast(table, BET, "cardDealt");

    expect(view).toMatchObject({
      phase: "dealing",
      round: { hands: [{ status: "waiting" }] },
    });
  });

  it("moves to the dealer as a blackjack is revealed", () => {
    const table = seatedTable([1], { shoeTop: ["ST", "CK", "S9", "DA"] });

    const view = viewAtLast(table, BET, "holeCardRevealed");

    expect(view?.phase).toBe("dealerPlay");
  });
});

describe("the projected deadline", () => {
  const BET = { type: "bet", seat: 1, amountCents: 1000 } as const;

  it.each(["hit", "stand", "double", "split", "surrender"] as const)(
    "ends with the first event of a %s",
    (type) => {
      const pair = seatedTable([1], { shoeTop: ["S4", "H7", "D4", "D9"] });
      const { state } = applied(pair, BET);

      const [first] = viewsAfter(state, { type, seat: 1 });

      expect(first?.deadline).toBeNull();
    },
  );

  it("ends when the last player leaves an open betting window", () => {
    const { state: betting } = applied(seatedTable([1, 2]), BET);
    const { state } = applied(betting, { type: "withdrawBet", seat: 1 });
    const { state: alone } = applied(state, { type: "leave", seat: 2 });

    const last = viewsAfter(alone, { type: "leave", seat: 1 }).at(-1);

    expect(last?.deadline).toBeNull();
  });

  it("ends when a betting window closes with no bets", () => {
    const { state: betting } = applied(seatedTable([1, 2]), BET);
    const { state } = applied(betting, { type: "withdrawBet", seat: 1 });

    const last = viewsAfter(state, {
      type: "timerExpired",
      deadlineId: state.nextDeadline?.id ?? -1,
    }).at(-1);

    expect(last?.deadline).toBeNull();
  });
});
