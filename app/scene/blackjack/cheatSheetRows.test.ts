import { describe, expect, it } from "vitest";

import { DEFAULT_TABLE_RULES, strategyChart } from "@aceface/engine/blackjack";
import type { ChartRow } from "@aceface/engine/blackjack";

import { cheatSheetRows, isSpot } from "@/scene/blackjack/cheatSheetRows";
import type { SheetRow } from "@/scene/blackjack/cheatSheetRows";

const HITS: ChartRow["moves"] = [["hit", "stand"]];
const STANDS: ChartRow["moves"] = [["stand", "hit"]];
const SIX_INDEX = 4;

const TEENS: SheetRow = {
  kind: "hard",
  values: [13, 14],
  label: "13–14",
  cells: [],
};

describe("cheatSheetRows", () => {
  it("puts neighbouring totals that play alike in one row", () => {
    const rows = cheatSheetRows([
      { kind: "hard", value: 5, moves: HITS },
      { kind: "hard", value: 6, moves: HITS },
      { kind: "hard", value: 7, moves: STANDS },
    ]);

    expect(rows.map(({ label }) => label)).toEqual(["5–6", "7"]);
  });

  it("keeps hard and soft totals apart", () => {
    const rows = cheatSheetRows([
      { kind: "hard", value: 20, moves: STANDS },
      { kind: "soft", value: 20, moves: STANDS },
    ]);

    expect(rows).toHaveLength(2);
  });

  it("gives every pair a row of its own", () => {
    const rows = cheatSheetRows([
      { kind: "pair", value: 10, moves: HITS },
      { kind: "pair", value: 1, moves: HITS },
    ]);

    expect(rows.map(({ label }) => label)).toEqual(["10,10", "A,A"]);
  });

  it("adds what to do when a double isn't allowed", () => {
    const [row] = cheatSheetRows([
      { kind: "soft", value: 18, moves: [["double", "stand", "hit"]] },
    ]);

    expect(row?.cells[0]?.code).toBe("Ds");
  });

  it("covers every hand on the default table's chart", () => {
    const chart = strategyChart(DEFAULT_TABLE_RULES);

    const covered = cheatSheetRows(chart).flatMap(({ values }) => values);

    expect(covered).toEqual(chart.map(({ value }) => value));
  });
});

describe("isSpot", () => {
  it("finds a total inside a row of several", () => {
    const spot = {
      hand: { kind: "hard", value: 14 },
      upCardValue: 6,
    } as const;

    expect(isSpot(spot, TEENS, SIX_INDEX)).toBe(true);
  });

  it("doesn't take a soft total for a hard one", () => {
    const spot = {
      hand: { kind: "soft", value: 14 },
      upCardValue: 6,
    } as const;

    expect(isSpot(spot, TEENS, SIX_INDEX)).toBe(false);
  });

  it("is nowhere while you've nothing to decide", () => {
    expect(isSpot(null, TEENS, SIX_INDEX)).toBe(false);
  });
});
