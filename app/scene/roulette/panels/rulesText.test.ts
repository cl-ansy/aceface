import { expect, it } from "vitest";

import { createTableRules } from "@aceface/engine/roulette";
import type { TableRules } from "@aceface/engine/roulette";

import { rulesSummary } from "@/scene/roulette/panels/rulesText";

/** The dialog's rows by their labels. */
function rows(rules: Partial<TableRules> = {}): ReadonlyMap<string, string> {
  return new Map(
    rulesSummary(createTableRules(rules)).flatMap((group) =>
      group.rows.map(({ label, value }) => [label, value] as const),
    ),
  );
}

it.each([
  ["Straight", "Pays 35 to 1."],
  ["Split", "Pays 17 to 1."],
  ["Street", "Pays 11 to 1."],
  ["Corner", "Pays 8 to 1."],
  ["Six line", "Pays 5 to 1."],
  ["Dozen", "Pays 2 to 1."],
  ["Column", "Pays 2 to 1."],
  ["Even money", "Pays 1 to 1."],
])("says what a %s bet pays", (label, payout) => {
  expect(rows().get(label)).toContain(payout);
});

it("gives a double-zero wheel's house edge", () => {
  expect(rows().get("House edge")).toBe("5.26% on every bet");
});

it.each([
  ["Minimum", "5 on a spot"],
  ["Maximum", "500 on a spot"],
])("gives the table's %s", (label, value) => {
  const limits = { minBetCents: 500, maxBetCents: 50_000 };

  expect(rows(limits).get(label)).toBe(value);
});

it("says when there's no maximum", () => {
  expect(rows({ maxBetCents: null }).get("Maximum")).toBe("None");
});
