import { describe, expect, it } from "vitest";

import { DECK } from "../../cards.ts";
import { fullShoe } from "../state.ts";
import {
  isSubsequence,
  orderFromTop,
  parseScenario,
} from "./scenarioRunner.ts";

const minimalScenario = {
  id: "minimal",
  title: "A minimal scenario",
  seats: { "1": 100_000 },
  shoeTop: ["HA"],
  intents: [],
  expect: { balances: { "1": 100_000 }, events: [] },
};

describe("isSubsequence", () => {
  it("matches events in order with others between", () => {
    expect(
      isSubsequence(
        ["betPlaced", "betsLocked"],
        ["betPlaced", "x", "betsLocked"],
      ),
    ).toBe(true);
  });

  it("refuses events out of order", () => {
    expect(
      isSubsequence(["betsLocked", "betPlaced"], ["betPlaced", "betsLocked"]),
    ).toBe(false);
  });

  it("refuses a missing event", () => {
    expect(isSubsequence(["roundEnded"], ["betPlaced"])).toBe(false);
  });
});

describe("orderFromTop", () => {
  describe("with one deck", () => {
    const order = orderFromTop(["HA", "S2"], fullShoe(1));

    it("keeps the deck's size", () => {
      expect(order).toHaveLength(DECK.length);
    });

    it("puts the top first, then the rest in deck order", () => {
      expect(order.slice(0, 3)).toEqual(["HA", "S2", "H2"]);
    });

    it("drops the top's copy from the rest", () => {
      expect(order.filter((card) => card === "HA")).toHaveLength(1);
    });
  });

  describe("with six decks", () => {
    const order = orderFromTop(["HA"], fullShoe(6));

    it("keeps the shoe's size", () => {
      expect(order).toHaveLength(DECK.length * 6);
    });

    it("keeps every copy of a top card", () => {
      expect(order.filter((card) => card === "HA")).toHaveLength(6);
    });
  });
});

describe("parseScenario", () => {
  it("loads a minimal scenario as one default case", () => {
    const scenario = parseScenario(minimalScenario, "minimal");

    expect(scenario.cases.map((scenarioCase) => scenarioCase.variant)).toEqual([
      "default",
    ]);
  });

  it("refuses a shoe top with more copies of a card than the decks hold", () => {
    const scenario = {
      ...minimalScenario,
      rules: { deckCount: 1 },
      shoeTop: ["HA", "HA"],
    };

    expect(() => parseScenario(scenario, "minimal")).toThrow(
      "HA appears more often than the cards hold",
    );
  });

  it("refuses an unknown field", () => {
    expect(() =>
      parseScenario({ ...minimalScenario, cutCardAt: 10 }, "minimal"),
    ).toThrow();
  });

  it("refuses a card name that isn't in the deck", () => {
    expect(() =>
      parseScenario({ ...minimalScenario, shoeTop: ["H1"] }, "minimal"),
    ).toThrow();
  });
});
