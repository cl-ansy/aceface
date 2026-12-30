import { describe, expect, it } from "vitest";

import type { PlayerAction } from "./intents.ts";
import { legalActions } from "./reducer.ts";
import { createTableRules } from "./rules.ts";
import type { TableRules } from "./rules.ts";
import type { Hand, TableState } from "./state.ts";
import {
  addDecision,
  basicAction,
  chartSpot,
  strategyChart,
} from "./strategy.ts";
import type { ChartSpot, StrategyStats } from "./strategy.ts";
import { UP_CARD_VALUES } from "./strategyCharts.ts";
import type { ChartHand } from "./strategyCharts.ts";
import { applied, seatedTable } from "./testing/tables.ts";
import { viewFor } from "./view.ts";

const SEAT = 1;
const BET_CENTS = 1000;

const UP_CARD_COUNT = 10;

function range(first: number, last: number): Array<number> {
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

/** "double, else hit" for a hand against an up card, both as the chart counts them. */
function play(
  overrides: Partial<TableRules>,
  { kind, value }: ChartHand,
  upCardValue: number,
): string | undefined {
  const row = strategyChart(createTableRules(overrides)).find(
    (each) => each.kind === kind && each.values.includes(value),
  );
  const cell = row?.cells[UP_CARD_VALUES.indexOf(upCardValue)];
  return cell && [cell.move, cell.otherwise].filter(Boolean).join(", else ");
}

const EVERY_CHART = ([1, 2, 4, 6, 8] as const).flatMap((deckCount) =>
  [false, true].map((dealerHitsSoft17) => ({ deckCount, dealerHitsSoft17 })),
);

describe("strategyChart", () => {
  it.each(EVERY_CHART)(
    "has every hand once with $deckCount decks, hits soft 17 $dealerHitsSoft17",
    (rules) => {
      const chart = strategyChart(createTableRules(rules));
      const valuesOf = (kind: ChartHand["kind"]) =>
        chart.flatMap((row) => (row.kind === kind ? row.values : []));

      expect([valuesOf("hard"), valuesOf("soft"), valuesOf("pair")]).toEqual([
        range(4, 20),
        range(12, 20),
        [2, 3, 4, 6, 7, 8, 9, 1],
      ]);
    },
  );

  it.each(EVERY_CHART)(
    "has every up card with $deckCount decks, hits soft 17 $dealerHitsSoft17",
    (rules) => {
      const widths = strategyChart(createTableRules(rules)).map(
        ({ cells }) => cells.length,
      );

      expect(new Set(widths)).toEqual(new Set([UP_CARD_COUNT]));
    },
  );

  const ELEVEN: ChartHand = { kind: "hard", value: 11 };
  const SIXES: ChartHand = { kind: "pair", value: 6 };
  const ACE = 1;

  it("hits 11 against an ace where six decks stand on soft 17", () => {
    const rules = { deckCount: 6, dealerHitsSoft17: false } as const;

    expect(play(rules, ELEVEN, ACE)).toBe("hit");
  });

  it("doubles 11 against an ace where six decks hit soft 17", () => {
    const rules = { deckCount: 6, dealerHitsSoft17: true } as const;

    expect(play(rules, ELEVEN, ACE)).toBe("double, else hit");
  });

  it("doubles 11 against an ace with two decks", () => {
    const rules = { deckCount: 2, dealerHitsSoft17: false } as const;

    expect(play(rules, ELEVEN, ACE)).toBe("double, else hit");
  });

  it("splits sixes against a 2 where split hands can double", () => {
    expect(play({ doubleAfterSplit: true }, SIXES, 2)).toBe("split");
  });

  it("hits sixes against a 2 where they can't", () => {
    expect(play({ doubleAfterSplit: false }, SIXES, 2)).toBe("hit");
  });
});

/** Seat 1's turn, or its insurance offer, with `shoeTop` dealt: its card, the up card, its card, the hole card, then the draws. */
function dealt(
  shoeTop: Hand,
  {
    rules,
    balanceCents,
  }: { rules?: Partial<TableRules>; balanceCents?: number } = {},
): TableState {
  return applied(seatedTable([SEAT], { rules, shoeTop, balanceCents }), {
    type: "bet",
    seat: SEAT,
    amountCents: BET_CENTS,
  }).state;
}

function after(
  state: TableState,
  ...types: ReadonlyArray<"hit" | "split">
): TableState {
  return types.reduce(
    (current, type) => applied(current, { type, seat: SEAT }).state,
    state,
  );
}

function basic(state: TableState): PlayerAction | null {
  return basicAction(state, SEAT, legalActions(state, SEAT));
}

describe("basicAction", () => {
  it("doubles 11 against a 6", () => {
    expect(basic(dealt(["H5", "D6", "S6", "CT"]))).toEqual({ type: "double" });
  });

  it("hits a three-card 11 it would double on two", () => {
    const state = after(dealt(["H2", "D6", "S3", "CT", "D6"]), "hit");

    expect(basic(state)).toEqual({ type: "hit" });
  });

  it("stands on a three-card soft 18 it would double on two", () => {
    const state = after(dealt(["HA", "D6", "S3", "CT", "D4"]), "hit");

    expect(basic(state)).toEqual({ type: "stand" });
  });

  it("hits 11 when the balance can't cover a double", () => {
    const state = dealt(["H5", "D6", "S6", "CT"], { balanceCents: BET_CENTS });

    expect(basic(state)).toEqual({ type: "hit" });
  });

  it("surrenders 16 against a ten", () => {
    expect(basic(dealt(["HT", "DT", "S6", "C8"]))).toEqual({
      type: "surrender",
    });
  });

  it("splits a pair again under the split limit", () => {
    const state = after(dealt(["H8", "D6", "S8", "CT", "D8"]), "split");

    expect(basic(state)).toEqual({ type: "split" });
  });

  it("plays a pair as its total at the split limit", () => {
    const state = after(
      dealt(["H8", "D6", "S8", "CT", "D8"], { rules: { maxSplitHands: 2 } }),
      "split",
    );

    expect(basic(state)).toEqual({ type: "stand" });
  });

  it("hits a split ace where the table lets it", () => {
    const state = after(
      dealt(["HA", "D6", "SA", "CT", "D5"], { rules: { hitSplitAces: true } }),
      "split",
    );

    expect(basic(state)).toEqual({ type: "hit" });
  });

  it("splits aces again where the table lets it", () => {
    const state = after(
      dealt(["HA", "D6", "SA", "CT", "DA"], { rules: { resplitAces: true } }),
      "split",
    );

    expect(basic(state)).toEqual({ type: "split" });
  });

  it("doubles fives rather than splitting them", () => {
    expect(basic(dealt(["H5", "D6", "S5", "CT"]))).toEqual({ type: "double" });
  });

  it("hits aces that can't split", () => {
    const state = dealt(["HA", "D6", "SA", "CT"], { balanceCents: BET_CENTS });

    expect(basic(state)).toEqual({ type: "hit" });
  });

  it("declines insurance", () => {
    expect(basic(dealt(["HT", "DA", "S9", "C8"]))).toEqual({
      type: "insurance",
      take: false,
    });
  });

  it("declines even money", () => {
    expect(basic(dealt(["HT", "DA", "SA", "C8"]))).toEqual({
      type: "evenMoney",
      take: false,
    });
  });

  it("has nothing to say between rounds", () => {
    expect(basic(seatedTable([SEAT]))).toBeNull();
  });

  it("picks the same from a player's view, which hides the hole card", () => {
    const view = viewFor(dealt(["H5", "D6", "S6", "CT"]), [SEAT]);

    expect(basicAction(view, SEAT, view.you?.seats[0]?.actions ?? [])).toEqual({
      type: "double",
    });
  });
});

function spot(state: TableState): ChartSpot | null {
  return chartSpot(state, SEAT, legalActions(state, SEAT));
}

describe("chartSpot", () => {
  it("finds a soft total and the up card", () => {
    expect(spot(dealt(["HA", "DK", "S6", "C8"]))).toEqual({
      hand: { kind: "soft", value: 17 },
      upCardValue: 10,
    });
  });

  it("finds a pair by its card", () => {
    expect(spot(dealt(["HA", "D6", "SA", "C8"]))?.hand).toEqual({
      kind: "pair",
      value: 1,
    });
  });

  it("counts a pair that never splits as its total", () => {
    expect(spot(dealt(["HQ", "D6", "SK", "C8"]))?.hand).toEqual({
      kind: "hard",
      value: 20,
    });
  });

  it("counts a pair that can't split as its total", () => {
    const state = dealt(["H8", "D6", "S8", "CT"], { balanceCents: BET_CENTS });

    expect(spot(state)?.hand).toEqual({ kind: "hard", value: 16 });
  });

  it("is null while insurance is offered", () => {
    expect(spot(dealt(["HT", "DA", "S9", "C8"]))).toBeNull();
  });
});

describe("addDecision", () => {
  const BEFORE: StrategyStats = { decisions: 4, basic: 3 };

  function decided(state: TableState, action: PlayerAction): StrategyStats {
    return addDecision(BEFORE, state, SEAT, legalActions(state, SEAT), action);
  }

  it("counts basic strategy's pick", () => {
    const state = dealt(["H5", "D6", "S6", "CT"]);

    expect(decided(state, { type: "double" })).toEqual({
      decisions: 5,
      basic: 4,
    });
  });

  it("counts any other play as a decision only", () => {
    const state = dealt(["H5", "D6", "S6", "CT"]);

    expect(decided(state, { type: "hit" })).toEqual({ decisions: 5, basic: 3 });
  });

  it("counts taking insurance as a decision only", () => {
    const state = dealt(["HT", "DA", "S9", "C8"]);

    expect(decided(state, { type: "insurance", take: true })).toEqual({
      decisions: 5,
      basic: 3,
    });
  });

  it("leaves out an action that isn't legal", () => {
    const state = dealt(["H5", "D6", "S6", "CT"]);

    expect(decided(state, { type: "split" })).toEqual(BEFORE);
  });

  it("leaves out leaving in the middle of a hand", () => {
    const state = dealt(["H5", "D6", "S6", "CT"]);

    expect(decided(state, { type: "leave" })).toEqual(BEFORE);
  });
});
