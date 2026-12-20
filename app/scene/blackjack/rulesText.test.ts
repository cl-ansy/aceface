import { describe, expect, it } from "vitest";

import { createTableRules, DEFAULT_TABLE_RULES } from "@game/blackjack/rules";
import type { TableRules } from "@game/blackjack/rules";

import { rulesPlacard, rulesSummary } from "@/scene/blackjack/rulesText";

function rowValue(rules: TableRules, field: keyof TableRules): string {
  const row = rulesSummary(rules)
    .flatMap(({ rows }) => rows)
    .find(({ fields }) => fields.includes(field));
  if (!row) {
    throw new Error(`No row shows ${field}`);
  }
  return row.value;
}

describe("rulesPlacard", () => {
  it("says the dealer stands on soft 17 at an S17 table", () => {
    const placard = rulesPlacard(createTableRules({ dealerHitsSoft17: false }));

    expect(placard.dealer).toBe("Dealer stands on soft 17");
  });

  it("says the dealer hits soft 17 at an H17 table", () => {
    const placard = rulesPlacard(createTableRules({ dealerHitsSoft17: true }));

    expect(placard.dealer).toBe("Dealer hits soft 17");
  });

  it("gives the payout, the shoe and the minimum bet", () => {
    const placard = rulesPlacard(DEFAULT_TABLE_RULES);

    expect(placard.details).toEqual([
      "Blackjack pays 3 to 2",
      "6 decks · Bets from 1",
    ]);
  });

  it("gives both bet limits at a table with a maximum", () => {
    const placard = rulesPlacard(createTableRules({ maxBetCents: 50_000 }));

    expect(placard.details[1]).toBe("6 decks · Bets 1 to 500");
  });
});

describe("rulesSummary", () => {
  it("shows every table setting", () => {
    const shown = new Set(
      rulesSummary(DEFAULT_TABLE_RULES).flatMap(({ rows }) =>
        rows.flatMap(({ fields }) => fields),
      ),
    );

    expect([...shown].toSorted()).toEqual(
      Object.keys(DEFAULT_TABLE_RULES).toSorted(),
    );
  });

  it.each([
    ["anyTwo", "Any first two cards"],
    ["nineToEleven", "First two cards totaling 9, 10 or 11"],
    ["tenToEleven", "First two cards totaling 10 or 11"],
  ] as const)("writes doubling on %s as %s", (doubleOn, value) => {
    const rules = createTableRules({ doubleOn });

    expect(rowValue(rules, "doubleOn")).toBe(value);
  });

  it("says surrender isn't offered when it's off", () => {
    const rules = createTableRules({ surrender: "none" });

    expect(rowValue(rules, "surrender")).toBe("Not offered");
  });

  it("calls surrender late when it's on", () => {
    const rules = createTableRules({ surrender: "late" });

    expect(rowValue(rules, "surrender")).toMatch(/^Late/);
  });

  it("gives a split limit of 2 hands", () => {
    const rules = createTableRules({ maxSplitHands: 2 });

    expect(rowValue(rules, "maxSplitHands")).toBe("2 hands");
  });

  it("allows resplitting aces when the table does", () => {
    const rules = createTableRules({ resplitAces: true });

    expect(rowValue(rules, "resplitAces")).toBe("Yes");
  });

  it("names the currency once in the bet limits", () => {
    const rules = createTableRules({ minBetCents: 500, maxBetCents: 100_000 });

    expect(rowValue(rules, "minBetCents")).toBe("5 to 1,000 credits");
  });

  it("says there's no maximum at a table without one", () => {
    const rules = createTableRules({ minBetCents: 500 });

    expect(rowValue(rules, "minBetCents")).toBe(
      "5 credits minimum, no maximum",
    );
  });

  it("writes windows in seconds", () => {
    const rules = createTableRules({ turnTimeoutMs: 30_000 });

    expect(rowValue(rules, "turnTimeoutMs")).toBe("30 seconds, then you stand");
  });

  it("puts the cut card three quarters in at the default penetration", () => {
    expect(rowValue(DEFAULT_TABLE_RULES, "penetration")).toBe(
      "About three quarters in",
    );
  });
});
