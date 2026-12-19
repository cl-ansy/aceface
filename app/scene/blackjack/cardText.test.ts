import { describe, expect, it } from "vitest";

import { HIDDEN_CARD } from "@game/blackjack/view";

import { cardLabel, totalLabel } from "@/scene/blackjack/cardText";

describe("cardLabel", () => {
  it.each([
    ["DJ", "J♦"],
    ["CT", "10♣"],
    ["HA", "A♥"],
    ["S2", "2♠"],
    [HIDDEN_CARD, "?"],
  ] as const)("writes %s as %s", (card, label) => {
    expect(cardLabel(card)).toBe(label);
  });
});

describe("totalLabel", () => {
  it("adds up a hard hand", () => {
    expect(totalLabel(["DJ", "C9"], false)).toBe("19");
  });

  it("marks a soft hand", () => {
    expect(totalLabel(["HA", "S6"], false)).toBe("soft 17");
  });

  it("calls a hand over 21 a bust", () => {
    expect(totalLabel(["S5", "SJ", "DQ"], false)).toBe("bust");
  });

  it("calls a natural a blackjack", () => {
    expect(totalLabel(["HA", "DK"], true)).toBe("blackjack");
  });

  it("counts only the face-up cards", () => {
    expect(totalLabel(["S9", HIDDEN_CARD], false)).toBe("9");
  });

  it("is empty with no face-up cards", () => {
    expect(totalLabel([], false)).toBe("");
  });
});
