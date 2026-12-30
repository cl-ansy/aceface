import { cardValue, handValue } from "./hand.ts";
import type { PlayerAction } from "./intents.ts";
import type { LegalAction } from "./reducer.ts";
import type { SeatNumber, TableRules } from "./rules.ts";
import type { Hand, HandStatus } from "./state.ts";
import {
  NEVER_SPLIT_VALUES,
  publishedChart,
  UP_CARD_VALUES,
} from "./strategyCharts.ts";
import type { ChartHand } from "./strategyCharts.ts";
import { HIDDEN_CARD } from "./view.ts";
import type { ClientCard } from "./view.ts";

const PLAY_MOVES = [
  "hit",
  "stand",
  "double",
  "split",
  "surrender",
] as const satisfies ReadonlyArray<LegalAction>;

export type PlayMove = (typeof PLAY_MOVES)[number];

export type ChartCell = {
  readonly move: PlayMove;
  /** What to do when a double or a surrender isn't allowed. */
  readonly otherwise: PlayMove | null;
};

/** The hands that play alike, with a cell for each of `UP_CARD_VALUES`. */
export type ChartRow = {
  readonly kind: ChartHand["kind"];
  readonly values: ReadonlyArray<number>;
  readonly cells: ReadonlyArray<ChartCell>;
};

/** Where on the chart a hand stands. */
export type ChartSpot = {
  readonly hand: ChartHand;
  readonly upCardValue: number;
};

/** What strategy needs to know of a table: the host's state and a client's view both fit. */
type StrategyTable = {
  readonly rules: TableRules;
  readonly round: {
    readonly dealer: ReadonlyArray<ClientCard>;
    readonly hands: ReadonlyArray<{
      readonly seat: SeatNumber;
      readonly cards: Hand;
      readonly status: HandStatus;
    }>;
  } | null;
};

const CODE_CELLS: Readonly<Record<string, ChartCell>> = {
  H: { move: "hit", otherwise: null },
  S: { move: "stand", otherwise: null },
  P: { move: "split", otherwise: null },
  Dh: { move: "double", otherwise: "hit" },
  Ds: { move: "double", otherwise: "stand" },
  Rh: { move: "surrender", otherwise: "hit" },
  Rs: { move: "surrender", otherwise: "stand" },
  Rp: { move: "surrender", otherwise: "split" },
};

/** Codes that split only where a split hand can double, and what they are where it can't. */
const WITHOUT_DOUBLE_AFTER_SPLIT: Readonly<Record<string, string>> = {
  Ph: "H",
  Pd: "Dh",
  Ps: "S",
  Pr: "Rp",
};

function chartCell(code: string, rules: TableRules): ChartCell {
  const withoutDouble = WITHOUT_DOUBLE_AFTER_SPLIT[code];
  const splits = withoutDouble !== undefined && rules.doubleAfterSplit;
  const resolved = splits ? "P" : (withoutDouble ?? code);
  const cell = CODE_CELLS[resolved];
  if (cell === undefined) {
    throw new Error(`Not a chart code: ${code}`);
  }
  return cell;
}

/** The basic strategy chart for a table's rules. */
export function strategyChart(rules: TableRules): ReadonlyArray<ChartRow> {
  return publishedChart(rules).map(([kind, values, codes]) => ({
    kind,
    values,
    cells: codes.split(" ").map((code) => chartCell(code, rules)),
  }));
}

/**
 * Where the hand `seat` is deciding on stands on the chart, or null when it
 * isn't playing one. A pair that can't or never should split counts as its total.
 */
export function chartSpot(
  table: StrategyTable,
  seat: SeatNumber,
  actions: ReadonlyArray<LegalAction>,
): ChartSpot | null {
  const upCard = table.round?.dealer[0];
  const hand = table.round?.hands.find(
    (each) => each.seat === seat && each.status === "acting",
  );
  const firstCard = hand?.cards[0];
  if (
    !actions.includes("stand") ||
    upCard === undefined ||
    upCard === HIDDEN_CARD ||
    hand === undefined ||
    firstCard === undefined
  ) {
    return null;
  }
  const upCardValue = cardValue(upCard);
  const pairValue = cardValue(firstCard);
  if (actions.includes("split") && !NEVER_SPLIT_VALUES.includes(pairValue)) {
    return { hand: { kind: "pair", value: pairValue }, upCardValue };
  }
  const { total, soft } = handValue(hand.cards);
  return { hand: { kind: soft ? "soft" : "hard", value: total }, upCardValue };
}

/**
 * Basic strategy's pick of the `actions` the seat can take now, or null when
 * it has nothing to decide. It never takes insurance or even money, which
 * lose more than they win unless you count cards.
 */
export function basicAction(
  table: StrategyTable,
  seat: SeatNumber,
  actions: ReadonlyArray<LegalAction>,
): PlayerAction | null {
  if (actions.includes("insurance")) {
    return { type: "insurance", take: false };
  }
  if (actions.includes("evenMoney")) {
    return { type: "evenMoney", take: false };
  }
  const spot = chartSpot(table, seat, actions);
  if (spot === null) {
    return null;
  }
  const { hand, upCardValue } = spot;
  const cell = strategyChart(table.rules).find(
    ({ kind, values }) => kind === hand.kind && values.includes(hand.value),
  )?.cells[UP_CARD_VALUES.indexOf(upCardValue)];
  const move = [cell?.move, cell?.otherwise].find(
    (each) => each && actions.includes(each),
  );
  return move ? { type: move } : null;
}

/** How a player's own decisions compare with basic strategy. */
export type StrategyStats = {
  readonly decisions: number;
  /** The decisions that were basic strategy's pick. */
  readonly basic: number;
};

export const NO_STRATEGY_STATS: StrategyStats = { decisions: 0, basic: 0 };

function isSameAction(first: PlayerAction, second: PlayerAction): boolean {
  const firstTake = "take" in first ? first.take : null;
  const secondTake = "take" in second ? second.take : null;
  return first.type === second.type && firstTake === secondTake;
}

/**
 * Adds what the seat did with `actions` to choose from, at the table as it
 * was before. A bet, or anything else strategy has no say in, adds nothing.
 */
export function addDecision(
  stats: StrategyStats,
  table: StrategyTable,
  seat: SeatNumber,
  actions: ReadonlyArray<LegalAction>,
  action: PlayerAction,
): StrategyStats {
  const isPlay =
    action.type === "insurance" ||
    action.type === "evenMoney" ||
    PLAY_MOVES.some((move) => move === action.type);
  if (!isPlay || !actions.some((legal) => legal === action.type)) {
    return stats;
  }
  const basic = basicAction(table, seat, actions);
  if (basic === null) {
    return stats;
  }
  return {
    decisions: stats.decisions + 1,
    basic: stats.basic + (isSameAction(action, basic) ? 1 : 0),
  };
}
