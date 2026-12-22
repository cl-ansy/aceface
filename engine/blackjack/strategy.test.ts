import { describe, expect, it } from "vitest";

import type { PlayerAction } from "./intents.ts";
import { legalActions } from "./reducer.ts";
import { createTableRules } from "./rules.ts";
import type { TableRules } from "./rules.ts";
import type { Hand, TableState } from "./state.ts";
import {
  addDecision,
  bestAction,
  chartSpot,
  strategyChart,
} from "./strategy.ts";
import type {
  ChartHand,
  ChartSpot,
  PlayMove,
  StrategyStats,
} from "./strategy.ts";
import { applied, seatedTable } from "./testing/tables.ts";
import { viewFor } from "./view.ts";

const SEAT = 1;
const BET_CENTS = 1000;

const UP_CARDS = ["2", "3", "4", "5", "6", "7", "8", "9", "T", "A"];
const PAIRS: ReadonlyArray<number> = [2, 3, 4, 6, 7, 8, 9, 1];

type PublishedRow = readonly [
  kind: ChartHand["kind"],
  values: ReadonlyArray<number>,
  codes: string,
];
type PublishedChart = ReadonlyArray<PublishedRow>;

function pairRows(codes: ReadonlyArray<string>): PublishedChart {
  return codes.map((row, index) => [
    "pair",
    PAIRS.slice(index, index + 1),
    row,
  ]);
}

/*
  Wizard of Odds' charts, copied from the images on
  https://wizardofodds.com/games/blackjack/strategy/1-deck/, 2-decks/ and
  4-decks/ in their own codes: Dh doubles or else hits, Ds doubles or else
  stands, and Rh, Rs and Rp surrender or else hit, stand or split. Ph, Pd and
  Ps split only if the hands can double after it, and Pr is the 2-deck
  chart's Rp, which surrenders only if they can't.
*/
const ONE_DECK_S17: PublishedChart = [
  ["hard", [5, 6, 7], "H H H H H H H H H H"],
  ["hard", [8], "H H H Dh Dh H H H H H"],
  ["hard", [9], "Dh Dh Dh Dh Dh H H H H H"],
  ["hard", [10], "Dh Dh Dh Dh Dh Dh Dh Dh H H"],
  ["hard", [11], "Dh Dh Dh Dh Dh Dh Dh Dh Dh Dh"],
  ["hard", [12], "H H S S S H H H H H"],
  ["hard", [13, 14, 15], "S S S S S H H H H H"],
  ["hard", [16], "S S S S S H H H Rh Rh"],
  ["hard", [17, 18, 19, 20], "S S S S S S S S S S"],
  ["soft", [13, 14, 15, 16], "H H Dh Dh Dh H H H H H"],
  ["soft", [17], "Dh Dh Dh Dh Dh H H H H H"],
  ["soft", [18], "S Ds Ds Ds Ds S S H H S"],
  ["soft", [19], "S S S S Ds S S S S S"],
  ["soft", [20], "S S S S S S S S S S"],
  ...pairRows([
    "Ph P P P P P H H H H",
    "Ph Ph P P P P Ph H H H",
    "H H Ph Pd Pd H H H H H",
    "P P P P P Ph H H H H",
    "P P P P P P Ph H Rs H",
    "P P P P P P P P P P",
    "P P P P P S P P S S",
    "P P P P P P P P P P",
  ]),
];

const ONE_DECK_H17: PublishedChart = [
  ["hard", [4, 5, 6, 7], "H H H H H H H H H H"],
  ["hard", [8], "H H H Dh Dh H H H H H"],
  ["hard", [9], "Dh Dh Dh Dh Dh H H H H H"],
  ["hard", [10], "Dh Dh Dh Dh Dh Dh Dh Dh H H"],
  ["hard", [11], "Dh Dh Dh Dh Dh Dh Dh Dh Dh Dh"],
  ["hard", [12], "H H S S S H H H H H"],
  ["hard", [13, 14], "S S S S S H H H H H"],
  ["hard", [15], "S S S S S H H H H Rh"],
  ["hard", [16], "S S S S S H H H Rh Rh"],
  ["hard", [17], "S S S S S S S S S Rs"],
  ["hard", [18, 19, 20], "S S S S S S S S S S"],
  ["soft", [13, 14, 15, 16], "H H Dh Dh Dh H H H H H"],
  ["soft", [17], "Dh Dh Dh Dh Dh H H H H H"],
  ["soft", [18], "S Ds Ds Ds Ds S S H H H"],
  ["soft", [19], "S S S S Ds S S S S S"],
  ["soft", [20], "S S S S S S S S S S"],
  ...pairRows([
    "Ph P P P P P H H H H",
    "Ph Ph P P P P Ph H H H",
    "H H Ph Pd Pd H H H H H",
    "P P P P P Ph H H H H",
    "P P P P P P Ph H Rs Rh",
    "P P P P P P P P P P",
    "P P P P P S P P S Ps",
    "P P P P P P P P P P",
  ]),
];

const TWO_DECKS_S17: PublishedChart = [
  ["hard", [4, 5, 6, 7, 8], "H H H H H H H H H H"],
  ["hard", [9], "Dh Dh Dh Dh Dh H H H H H"],
  ["hard", [10], "Dh Dh Dh Dh Dh Dh Dh Dh H H"],
  ["hard", [11], "Dh Dh Dh Dh Dh Dh Dh Dh Dh Dh"],
  ["hard", [12], "H H S S S H H H H H"],
  ["hard", [13, 14], "S S S S S H H H H H"],
  ["hard", [15], "S S S S S H H H Rh H"],
  ["hard", [16], "S S S S S H H H Rh Rh"],
  ["hard", [17, 18, 19, 20], "S S S S S S S S S S"],
  ["soft", [13, 14], "H H H Dh Dh H H H H H"],
  ["soft", [15, 16], "H H Dh Dh Dh H H H H H"],
  ["soft", [17], "H Dh Dh Dh Dh H H H H H"],
  ["soft", [18], "S Ds Ds Ds Ds S S H H H"],
  ["soft", [19, 20], "S S S S S S S S S S"],
  ...pairRows([
    "Ph Ph P P P P H H H H",
    "Ph Ph P P P P H H H H",
    "H H H Ph Ph H H H H H",
    "P P P P P Ph H H H H",
    "P P P P P P Ph H H H",
    "P P P P P P P P P P",
    "P P P P P S P P S S",
    "P P P P P P P P P P",
  ]),
];

const TWO_DECKS_H17: PublishedChart = [
  ["hard", [4, 5, 6, 7, 8], "H H H H H H H H H H"],
  ["hard", [9], "Dh Dh Dh Dh Dh H H H H H"],
  ["hard", [10], "Dh Dh Dh Dh Dh Dh Dh Dh H H"],
  ["hard", [11], "Dh Dh Dh Dh Dh Dh Dh Dh Dh Dh"],
  ["hard", [12], "H H S S S H H H H H"],
  ["hard", [13, 14], "S S S S S H H H H H"],
  ["hard", [15, 16], "S S S S S H H H Rh Rh"],
  ["hard", [17], "S S S S S S S S S Rs"],
  ["hard", [18, 19, 20], "S S S S S S S S S S"],
  ["soft", [13], "H H H Dh Dh H H H H H"],
  ["soft", [14, 15, 16], "H H Dh Dh Dh H H H H H"],
  ["soft", [17], "H Dh Dh Dh Dh H H H H H"],
  ["soft", [18], "Ds Ds Ds Ds Ds S S H H H"],
  ["soft", [19], "S S S S Ds S S S S S"],
  ["soft", [20], "S S S S S S S S S S"],
  ...pairRows([
    "Ph Ph P P P P H H H H",
    "Ph Ph P P P P H H H H",
    "H H H Ph Ph H H H H H",
    "P P P P P Ph H H H H",
    "P P P P P P Ph H H H",
    "P P P P P P P P P Pr",
    "P P P P P S P P S S",
    "P P P P P P P P P P",
  ]),
];

const FOUR_TO_EIGHT_DECKS_S17: PublishedChart = [
  ["hard", [4, 5, 6, 7, 8], "H H H H H H H H H H"],
  ["hard", [9], "H Dh Dh Dh Dh H H H H H"],
  ["hard", [10], "Dh Dh Dh Dh Dh Dh Dh Dh H H"],
  ["hard", [11], "Dh Dh Dh Dh Dh Dh Dh Dh Dh H"],
  ["hard", [12], "H H S S S H H H H H"],
  ["hard", [13, 14], "S S S S S H H H H H"],
  ["hard", [15], "S S S S S H H H Rh H"],
  ["hard", [16], "S S S S S H H Rh Rh Rh"],
  ["hard", [17, 18, 19, 20], "S S S S S S S S S S"],
  ["soft", [13, 14], "H H H Dh Dh H H H H H"],
  ["soft", [15, 16], "H H Dh Dh Dh H H H H H"],
  ["soft", [17], "H Dh Dh Dh Dh H H H H H"],
  ["soft", [18], "S Ds Ds Ds Ds S S H H H"],
  ["soft", [19, 20], "S S S S S S S S S S"],
  ...pairRows([
    "Ph Ph P P P P H H H H",
    "Ph Ph P P P P H H H H",
    "H H H Ph Ph H H H H H",
    "Ph P P P P H H H H H",
    "P P P P P P H H H H",
    "P P P P P P P P P P",
    "P P P P P S P P S S",
    "P P P P P P P P P P",
  ]),
];

const FOUR_TO_EIGHT_DECKS_H17: PublishedChart = [
  ["hard", [4, 5, 6, 7, 8], "H H H H H H H H H H"],
  ["hard", [9], "H Dh Dh Dh Dh H H H H H"],
  ["hard", [10], "Dh Dh Dh Dh Dh Dh Dh Dh H H"],
  ["hard", [11], "Dh Dh Dh Dh Dh Dh Dh Dh Dh Dh"],
  ["hard", [12], "H H S S S H H H H H"],
  ["hard", [13, 14], "S S S S S H H H H H"],
  ["hard", [15], "S S S S S H H H Rh Rh"],
  ["hard", [16], "S S S S S H H Rh Rh Rh"],
  ["hard", [17], "S S S S S S S S S Rs"],
  ["hard", [18, 19, 20], "S S S S S S S S S S"],
  ["soft", [13, 14], "H H H Dh Dh H H H H H"],
  ["soft", [15, 16], "H H Dh Dh Dh H H H H H"],
  ["soft", [17], "H Dh Dh Dh Dh H H H H H"],
  ["soft", [18], "Ds Ds Ds Ds Ds S S H H H"],
  ["soft", [19], "S S S S Ds S S S S S"],
  ["soft", [20], "S S S S S S S S S S"],
  ...pairRows([
    "Ph Ph P P P P H H H H",
    "Ph Ph P P P P H H H H",
    "H H H Ph Ph H H H H H",
    "Ph P P P P H H H H H",
    "P P P P P P H H H H",
    "P P P P P P P P P Rp",
    "P P P P P S P P S S",
    "P P P P P P P P P P",
  ]),
];

const WITHOUT_DOUBLE_AFTER_SPLIT: Readonly<Record<string, string>> = {
  Ph: "H",
  Pd: "Dh",
  Ps: "S",
  Pr: "Rp",
};

const MOVE_LETTERS: Readonly<Record<PlayMove, string>> = {
  hit: "H",
  stand: "S",
  double: "D",
  split: "P",
  surrender: "R",
};

function cellName(kind: string, value: number, upCard: string): string {
  return `${kind} ${value} v ${upCard}`;
}

function publishedCells(
  chart: PublishedChart,
  doubleAfterSplit: boolean,
): Map<string, string> {
  return new Map(
    chart.flatMap(([kind, values, codes]) =>
      values.flatMap((value) =>
        codes.split(" ").map((code, index): [string, string] => {
          const conditional = WITHOUT_DOUBLE_AFTER_SPLIT[code];
          const resolved =
            conditional === undefined
              ? code
              : doubleAfterSplit
                ? "P"
                : conditional;
          return [cellName(kind, value, UP_CARDS[index] ?? ""), resolved];
        }),
      ),
    ),
  );
}

function cellCode([best, next]: ReadonlyArray<PlayMove>): string {
  if (best === undefined || next === undefined) {
    throw new Error("Every hand can at least hit or stand");
  }
  return best === "double" || best === "surrender"
    ? `${MOVE_LETTERS[best]}${MOVE_LETTERS[next].toLowerCase()}`
    : MOVE_LETTERS[best];
}

function chartCells(rules: TableRules): Map<string, string> {
  return new Map(
    strategyChart(rules).flatMap(({ kind, value, moves }) =>
      moves.map((ranked, index): [string, string] => [
        cellName(kind, value, UP_CARDS[index] ?? ""),
        cellCode(ranked),
      ]),
    ),
  );
}

/** Each cell that isn't as published, as "soft 13 v 5: H, not Dh". */
function differences(
  published: PublishedChart,
  overrides: Partial<TableRules>,
): Array<string> {
  const rules = createTableRules(overrides);
  const ours = chartCells(rules);
  return [...publishedCells(published, rules.doubleAfterSplit)].flatMap(
    ([cell, code]) =>
      ours.get(cell) === code
        ? []
        : [`${cell}: ${ours.get(cell)}, not ${code}`],
  );
}

const SIX_SEVEN_SPLITS = ["pair 6 v 7: H, not P", "pair 7 v 8: H, not P"];
const SEVENS_V_TEN = "pair 7 v T: Rh, not Rs";

type PublishedCase = {
  readonly decks: TableRules["deckCount"];
  readonly soft17: "stands" | "hits";
  readonly published: PublishedChart;
  /** Close cells, where leaving drawn cards in the shoe tips the pick. */
  readonly differs: ReadonlyArray<string>;
  readonly differsWithoutDoubleAfterSplit: ReadonlyArray<string>;
};

const PUBLISHED_CASES: ReadonlyArray<PublishedCase> = [
  {
    decks: 1,
    soft17: "stands",
    published: ONE_DECK_S17,
    differs: [SEVENS_V_TEN],
    differsWithoutDoubleAfterSplit: ["pair 2 v 3: H, not P", SEVENS_V_TEN],
  },
  {
    decks: 1,
    soft17: "hits",
    published: ONE_DECK_H17,
    differs: [SEVENS_V_TEN, "pair 9 v A: S, not P"],
    differsWithoutDoubleAfterSplit: ["pair 2 v 3: H, not P", SEVENS_V_TEN],
  },
  {
    decks: 2,
    soft17: "stands",
    published: TWO_DECKS_S17,
    differs: [
      "hard 11 v A: H, not Dh",
      "soft 14 v 4: Dh, not H",
      "soft 17 v 2: Dh, not H",
      ...SIX_SEVEN_SPLITS,
    ],
    differsWithoutDoubleAfterSplit: [
      "hard 11 v A: H, not Dh",
      "soft 14 v 4: Dh, not H",
      "soft 17 v 2: Dh, not H",
    ],
  },
  {
    decks: 2,
    soft17: "hits",
    published: TWO_DECKS_H17,
    differs: [
      "soft 17 v 2: Dh, not H",
      ...SIX_SEVEN_SPLITS,
      "pair 8 v A: Rp, not P",
    ],
    differsWithoutDoubleAfterSplit: ["soft 17 v 2: Dh, not H"],
  },
  ...([4, 6] as const).flatMap((decks): ReadonlyArray<PublishedCase> => [
    {
      decks,
      soft17: "stands",
      published: FOUR_TO_EIGHT_DECKS_S17,
      differs: [],
      differsWithoutDoubleAfterSplit: [],
    },
    {
      decks,
      soft17: "hits",
      published: FOUR_TO_EIGHT_DECKS_H17,
      differs: [],
      differsWithoutDoubleAfterSplit: [],
    },
  ]),
  {
    decks: 8,
    soft17: "stands",
    published: FOUR_TO_EIGHT_DECKS_S17,
    differs: ["soft 13 v 5: H, not Dh"],
    differsWithoutDoubleAfterSplit: ["soft 13 v 5: H, not Dh"],
  },
  {
    decks: 8,
    soft17: "hits",
    published: FOUR_TO_EIGHT_DECKS_H17,
    differs: [],
    differsWithoutDoubleAfterSplit: [],
  },
];

describe("strategyChart", () => {
  it.each(PUBLISHED_CASES)(
    "matches the published chart for $decks decks where the dealer $soft17 on soft 17",
    ({ decks, soft17, published, differs }) => {
      const rules = {
        deckCount: decks,
        dealerHitsSoft17: soft17 === "hits",
      };

      expect(differences(published, rules)).toEqual(differs);
    },
  );

  it.each(PUBLISHED_CASES)(
    "matches it without double after split: $decks decks, dealer $soft17",
    ({ decks, soft17, published, differsWithoutDoubleAfterSplit }) => {
      const rules = {
        deckCount: decks,
        dealerHitsSoft17: soft17 === "hits",
        doubleAfterSplit: false,
      };

      expect(differences(published, rules)).toEqual(
        differsWithoutDoubleAfterSplit,
      );
    },
  );

  it("leaves out surrender at a table without it", () => {
    const moves = strategyChart(createTableRules({ surrender: "none" }))
      .flatMap((row) => row.moves)
      .flat();

    expect(moves).not.toContain("surrender");
  });

  it("doubles only the totals the table allows", () => {
    const rows = strategyChart(createTableRules({ doubleOn: "tenToEleven" }));
    const doubled = rows.filter(({ moves }) => moves.flat().includes("double"));

    expect(doubled.map(({ kind, value }) => `${kind} ${value}`)).toEqual([
      "hard 10",
      "hard 11",
      "pair 5",
    ]);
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

function best(state: TableState): PlayerAction | null {
  return bestAction(state, SEAT, legalActions(state, SEAT));
}

describe("bestAction", () => {
  it("doubles 11 against a 6", () => {
    expect(best(dealt(["H5", "D6", "S6", "CT"]))).toEqual({ type: "double" });
  });

  it("hits a three-card 11 it would double on two", () => {
    const state = after(dealt(["H2", "D6", "S3", "CT", "D6"]), "hit");

    expect(best(state)).toEqual({ type: "hit" });
  });

  it("stands on a three-card soft 18 it would double on two", () => {
    const state = after(dealt(["HA", "D6", "S3", "CT", "D4"]), "hit");

    expect(best(state)).toEqual({ type: "stand" });
  });

  it("hits 11 when the balance can't cover a double", () => {
    const state = dealt(["H5", "D6", "S6", "CT"], { balanceCents: BET_CENTS });

    expect(best(state)).toEqual({ type: "hit" });
  });

  it("surrenders 16 against a ten", () => {
    expect(best(dealt(["HT", "DT", "S6", "C8"]))).toEqual({
      type: "surrender",
    });
  });

  it("splits a pair again under the split limit", () => {
    const state = after(dealt(["H8", "D6", "S8", "CT", "D8"]), "split");

    expect(best(state)).toEqual({ type: "split" });
  });

  it("plays a pair as its total at the split limit", () => {
    const state = after(
      dealt(["H8", "D6", "S8", "CT", "D8"], { rules: { maxSplitHands: 2 } }),
      "split",
    );

    expect(best(state)).toEqual({ type: "stand" });
  });

  it("hits a split ace where the table lets it", () => {
    const state = after(
      dealt(["HA", "D6", "SA", "CT", "D5"], { rules: { hitSplitAces: true } }),
      "split",
    );

    expect(best(state)).toEqual({ type: "hit" });
  });

  it("splits aces again where the table lets it", () => {
    const state = after(
      dealt(["HA", "D6", "SA", "CT", "DA"], { rules: { resplitAces: true } }),
      "split",
    );

    expect(best(state)).toEqual({ type: "split" });
  });

  it("declines insurance", () => {
    expect(best(dealt(["HT", "DA", "S9", "C8"]))).toEqual({
      type: "insurance",
      take: false,
    });
  });

  it("declines even money", () => {
    expect(best(dealt(["HT", "DA", "SA", "C8"]))).toEqual({
      type: "evenMoney",
      take: false,
    });
  });

  it("has nothing to say between rounds", () => {
    expect(best(seatedTable([SEAT]))).toBeNull();
  });

  it("picks the same from a player's view, which hides the hole card", () => {
    const view = viewFor(dealt(["H5", "D6", "S6", "CT"]), SEAT);

    expect(bestAction(view, SEAT, view.you?.actions ?? [])).toEqual({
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
    expect(spot(dealt(["HQ", "D6", "SK", "C8"]))?.hand).toEqual({
      kind: "pair",
      value: 10,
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
  const BEFORE: StrategyStats = { decisions: 4, best: 3 };

  function decided(state: TableState, action: PlayerAction): StrategyStats {
    return addDecision(BEFORE, state, SEAT, legalActions(state, SEAT), action);
  }

  it("counts basic strategy's pick as best", () => {
    const state = dealt(["H5", "D6", "S6", "CT"]);

    expect(decided(state, { type: "double" })).toEqual({
      decisions: 5,
      best: 4,
    });
  });

  it("counts any other play as a decision only", () => {
    const state = dealt(["H5", "D6", "S6", "CT"]);

    expect(decided(state, { type: "hit" })).toEqual({ decisions: 5, best: 3 });
  });

  it("counts taking insurance as a decision only", () => {
    const state = dealt(["HT", "DA", "S9", "C8"]);

    expect(decided(state, { type: "insurance", take: true })).toEqual({
      decisions: 5,
      best: 3,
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
