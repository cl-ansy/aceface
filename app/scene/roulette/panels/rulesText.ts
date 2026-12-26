import {
  MISSED_WINDOWS_BEFORE_RELEASE,
  POCKETS,
  spotCreditCents,
  SPOTS,
} from "@aceface/engine/roulette";
import type { Spot, TableRules } from "@aceface/engine/roulette";

import { formatAmount } from "@/lib/currency";
import type { FactGroup, FactRow } from "@/scene/common/panels/FactList";
import { payoutText } from "@/scene/roulette/hud/spotText";

const PERCENT = 100;
const EDGE_DECIMALS = 2;
const MS_PER_SECOND = 1000;

const BETS: ReadonlyArray<{
  readonly kind: Spot["kind"];
  readonly label: string;
  readonly covers: string;
}> = [
  { kind: "straight", label: "Straight", covers: "One number" },
  { kind: "split", label: "Split", covers: "Two that touch, on their line" },
  {
    kind: "street",
    label: "Street",
    covers: "A row of three, on its outside line, or a zero and two beside it",
  },
  {
    kind: "corner",
    label: "Corner",
    covers: "Four that meet, on their corner",
  },
  {
    kind: "sixLine",
    label: "Six line",
    covers: "Two rows of three, on the outside line between them",
  },
  { kind: "dozen", label: "Dozen", covers: "1 to 12, 13 to 24 or 25 to 36" },
  { kind: "column", label: "Column", covers: "The twelve in line with a 2:1" },
  {
    kind: "evenMoney",
    label: "Even money",
    covers: "Red, black, odd, even, 1 to 18 or 19 to 36",
  },
];

function spotOf(kind: Spot["kind"]): Spot {
  const spot = SPOTS.find((each) => each.kind === kind);
  if (spot === undefined) {
    throw new Error(`No spot of the kind ${kind}`);
  }
  return spot;
}

/** The share of every bet the house keeps over time. It's the same on every spot. */
function houseEdge({ id }: Spot): number {
  const returned = POCKETS.reduce(
    (sum, pocket) => sum + spotCreditCents(id, 1, pocket),
    0,
  );
  return 1 - returned / POCKETS.length;
}

function limitRows({
  minBetCents,
  maxBetCents,
}: TableRules): ReadonlyArray<FactRow> {
  return [
    { label: "Minimum", value: `${formatAmount(minBetCents)} on a spot` },
    {
      label: "Maximum",
      value:
        maxBetCents === null
          ? "None"
          : `${formatAmount(maxBetCents)} on a spot`,
    },
  ];
}

/** Every bet with what it covers and pays, and this table's odds, limits and timing. */
export function rulesSummary(rules: TableRules): ReadonlyArray<FactGroup> {
  const edge = (houseEdge(spotOf("straight")) * PERCENT).toFixed(EDGE_DECIMALS);
  return [
    {
      title: "Bets",
      rows: BETS.map(({ kind, label, covers }) => ({
        label,
        note: payoutText(spotOf(kind)),
        value: covers,
      })),
    },
    {
      title: "The table",
      rows: [
        { label: "0 and 00", value: "Every outside bet loses" },
        { label: "House edge", value: `${edge}% on every bet` },
        ...limitRows(rules),
        {
          label: "Betting",
          value: `${rules.bettingWindowMs / MS_PER_SECOND} seconds from the first bet`,
        },
        {
          label: "Your seat",
          value: `Lost after ${MISSED_WINDOWS_BEFORE_RELEASE} rounds in a row with no bet`,
        },
      ],
    },
  ];
}
