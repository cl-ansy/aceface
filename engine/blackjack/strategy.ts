import { DECK } from "../cards.ts";
import { dealerDraws } from "./dealer.ts";
import {
  BLACKJACK_TOTAL,
  cardValue,
  handValue,
  valueFromHardTotal,
} from "./hand.ts";
import type { PlayerAction } from "./intents.ts";
import { canDoubleTotal } from "./play.ts";
import type { LegalAction } from "./reducer.ts";
import { SURRENDER_LOSS_SHARE } from "./rules.ts";
import type { SeatNumber, TableRules } from "./rules.ts";
import { HIDDEN_CARD } from "./view.ts";
import type { ClientCard } from "./view.ts";
import type { Hand, HandStatus } from "./state.ts";

const PLAY_MOVES = [
  "hit",
  "stand",
  "double",
  "split",
  "surrender",
] as const satisfies ReadonlyArray<LegalAction>;

export type PlayMove = (typeof PLAY_MOVES)[number];

/** A row of the chart: a total, or for a pair the value of one of its cards. An ace counts 1. */
export type ChartHand = {
  readonly kind: "hard" | "soft" | "pair";
  readonly value: number;
};

export type ChartRow = ChartHand & {
  /**
   * For each of `UP_CARD_VALUES`, every move the table's rules could allow,
   * best first. A move can still be illegal at the time, such as a double on
   * three cards, and then the next one is the best.
   */
  readonly moves: ReadonlyArray<ReadonlyArray<PlayMove>>;
};

/** Where on the chart a hand stands. */
export type ChartSpot = {
  readonly hand: ChartHand;
  readonly upCardValue: number;
};

/** What strategy needs to know of a table: the host's state and a client's view both fit. */
export type StrategyTable = {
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

const ACE = 1;
const TEN = 10;
const CARD_VALUES = [ACE, 2, 3, 4, 5, 6, 7, 8, 9, TEN] as const;

/** The dealer's up cards in a chart's order, the ace last. */
export const UP_CARD_VALUES: ReadonlyArray<number> = [
  ...CARD_VALUES.filter((value) => value !== ACE),
  ACE,
];

const HARD_TOTALS = [
  4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
] as const;
const SOFT_TOTALS = [12, 13, 14, 15, 16, 17, 18, 19, 20] as const;
const ACE_HIGH = 11;

const CHART_HANDS: ReadonlyArray<ChartHand> = [
  ...HARD_TOTALS.map((value): ChartHand => ({ kind: "hard", value })),
  ...SOFT_TOTALS.map((value): ChartHand => ({ kind: "soft", value })),
  ...UP_CARD_VALUES.map((value): ChartHand => ({ kind: "pair", value })),
];

type TwoCards = readonly [number, number];
type Count = { readonly value: number; readonly count: number };
type Chance = { readonly value: number; readonly chance: number };

const COUNTS_PER_DECK: ReadonlyArray<Count> = CARD_VALUES.map((value) => ({
  value,
  count: DECK.filter((card) => cardValue(card) === value).length,
}));

function sum(numbers: ReadonlyArray<number>): number {
  return numbers.reduce((total, number) => total + number, 0);
}

function unseenCounts(
  deckCount: number,
  seen: ReadonlyArray<number>,
): ReadonlyArray<Count> {
  return COUNTS_PER_DECK.map(({ value, count }) => ({
    value,
    count: count * deckCount - seen.filter((card) => card === value).length,
  }));
}

function chances(counts: ReadonlyArray<Count>): ReadonlyArray<Chance> {
  const total = sum(counts.map(({ count }) => count));
  return counts.map(({ value, count }) => ({ value, chance: count / total }));
}

/** The hole card the peek has ruled out: a player only acts once the dealer has no blackjack. */
function ruledOutHoleCard(upCard: number): number | null {
  if (upCard === ACE) {
    return TEN;
  }
  return upCard === TEN ? ACE : null;
}

/**
 * The player's next card. The hole card is one of the unseen cards and isn't
 * the value the peek ruled out, so that value is a little likelier to come.
 */
function playerDraws(
  counts: ReadonlyArray<Count>,
  upCard: number,
): ReadonlyArray<Chance> {
  const ruledOut = ruledOutHoleCard(upCard);
  const possibleHoleCards = sum(
    counts.map(({ value, count }) => (value === ruledOut ? 0 : count)),
  );
  return chances(
    counts.map(({ value, count }) => ({
      value,
      count: value === ruledOut ? count : count - count / possibleHoleCards,
    })),
  );
}

/** The chance of each total the dealer can finish on, every bust counted as 22. */
type Finishes = ReadonlyMap<number, number>;

function dealerFinishes(
  counts: ReadonlyArray<Count>,
  upCard: number,
  rules: TableRules,
): Finishes {
  const ruledOut = ruledOutHoleCard(upCard);
  const holeCards = chances(counts.filter(({ value }) => value !== ruledOut));
  const draws = chances(counts);
  const finishesByHand = new Map<string, Finishes>();

  function finishesAfter(
    hardTotal: number,
    hasAce: boolean,
    cards: ReadonlyArray<Chance>,
  ): Finishes {
    const finishes = new Map<number, number>();
    for (const { value, chance } of cards) {
      const next = finishesFrom(hardTotal + value, hasAce || value === ACE);
      for (const [finish, nextChance] of next) {
        finishes.set(finish, (finishes.get(finish) ?? 0) + chance * nextChance);
      }
    }
    return finishes;
  }

  function finishesFrom(hardTotal: number, hasAce: boolean): Finishes {
    const key = `${hardTotal}:${hasAce}`;
    const known = finishesByHand.get(key);
    if (known !== undefined) {
      return known;
    }
    const hand = valueFromHardTotal(hardTotal, hasAce);
    const finishes = dealerDraws(hand, rules)
      ? finishesAfter(hardTotal, hasAce, draws)
      : new Map([[Math.min(hand.total, BLACKJACK_TOTAL + 1), 1]]);
    finishesByHand.set(key, finishes);
    return finishes;
  }

  return finishesAfter(upCard, upCard === ACE, holeCards);
}

/**
 * What each move is expected to win on these two cards, in bets. Cards come
 * from the unseen cards of a full shoe, and a drawn card isn't taken out for
 * the draws after it: exact odds take too long to work out in a browser, and
 * would change a handful of close cells.
 */
function moveValues(
  cards: TwoCards,
  isPair: boolean,
  upCard: number,
  rules: TableRules,
): ReadonlyMap<PlayMove, number> {
  const counts = unseenCounts(rules.deckCount, [...cards, upCard]);
  const finishes = dealerFinishes(counts, upCard, rules);
  const draws = playerDraws(counts, upCard);
  const drawnValues = new Map<string, number>();

  function expected(valueOf: (card: number) => number): number {
    return sum(draws.map(({ value, chance }) => chance * valueOf(value)));
  }

  function standValue(total: number): number {
    if (total > BLACKJACK_TOTAL) {
      return -1;
    }
    return sum(
      [...finishes].map(([finish, chance]) =>
        finish > BLACKJACK_TOTAL ? chance : chance * Math.sign(total - finish),
      ),
    );
  }

  /** The better of hitting and standing, all that's left after a hit. */
  function drawnValue(hardTotal: number, hasAce: boolean): number {
    const { total } = valueFromHardTotal(hardTotal, hasAce);
    if (total >= BLACKJACK_TOTAL) {
      return standValue(total);
    }
    const key = `${hardTotal}:${hasAce}`;
    const known = drawnValues.get(key);
    if (known !== undefined) {
      return known;
    }
    const value = Math.max(standValue(total), hitValue(hardTotal, hasAce));
    drawnValues.set(key, value);
    return value;
  }

  function hitValue(hardTotal: number, hasAce: boolean): number {
    return expected((card) =>
      drawnValue(hardTotal + card, hasAce || card === ACE),
    );
  }

  function doubleValue(hardTotal: number, hasAce: boolean): number {
    return (
      2 *
      expected((card) =>
        standValue(
          valueFromHardTotal(hardTotal + card, hasAce || card === ACE).total,
        ),
      )
    );
  }

  function splitHandValue(splitCard: number, secondCard: number): number {
    const hardTotal = splitCard + secondCard;
    const hasAce = splitCard === ACE || secondCard === ACE;
    const { total } = valueFromHardTotal(hardTotal, hasAce);
    if (splitCard === ACE && !rules.hitSplitAces) {
      return standValue(total);
    }
    const played = drawnValue(hardTotal, hasAce);
    const canDouble =
      splitCard !== ACE &&
      total < BLACKJACK_TOTAL &&
      rules.doubleAfterSplit &&
      canDoubleTotal(total, rules);
    return canDouble
      ? Math.max(played, doubleValue(hardTotal, hasAce))
      : played;
  }

  function splitValue(splitCard: number): number {
    const canResplit = splitCard !== ACE || rules.resplitAces;
    const pairValue = splitHandValue(splitCard, splitCard);

    /** `waiting` hands hold only the split card, out of `seatHands` in all. */
    function handsValue(waiting: number, seatHands: number): number {
      if (waiting === 0) {
        return 0;
      }
      const othersValue = handsValue(waiting - 1, seatHands);
      const keptPairValue = pairValue + othersValue;
      const pairedValue =
        canResplit && seatHands < rules.maxSplitHands
          ? Math.max(keptPairValue, handsValue(waiting + 1, seatHands + 1))
          : keptPairValue;
      return expected((card) =>
        card === splitCard
          ? pairedValue
          : splitHandValue(splitCard, card) + othersValue,
      );
    }

    return handsValue(2, 2);
  }

  const [first, second] = cards;
  const hardTotal = first + second;
  const hasAce = first === ACE || second === ACE;
  const { total } = valueFromHardTotal(hardTotal, hasAce);
  const values = new Map<PlayMove, number>([
    ["stand", standValue(total)],
    ["hit", hitValue(hardTotal, hasAce)],
  ]);
  if (canDoubleTotal(total, rules)) {
    values.set("double", doubleValue(hardTotal, hasAce));
  }
  if (isPair) {
    values.set("split", splitValue(first));
  }
  if (rules.surrender === "late") {
    values.set("surrender", -SURRENDER_LOSS_SHARE);
  }
  return values;
}

/** Every two cards that make a row's hand. */
function twoCardHands({ kind, value }: ChartHand): ReadonlyArray<TwoCards> {
  switch (kind) {
    case "pair":
      return [[value, value]];
    case "soft":
      return [[ACE, value - ACE_HIGH]];
    case "hard":
      return CARD_VALUES.flatMap((low): ReadonlyArray<TwoCards> => {
        const high = value - low;
        return low !== ACE && high >= low && high <= TEN ? [[low, high]] : [];
      });
  }
}

/** How many ways the unseen cards deal these two. */
function dealtWays(
  [first, second]: TwoCards,
  counts: ReadonlyArray<Count>,
): number {
  const countOf = (value: number) =>
    counts.find((each) => each.value === value)?.count ?? 0;
  return first === second
    ? (countOf(first) * (countOf(first) - 1)) / 2
    : countOf(first) * countOf(second);
}

/**
 * Every move on a chart's hand, best first. A total takes the average of the
 * two-card hands that make it, as a printed chart does, so 8-7 plays as any
 * other hard 15.
 */
function rankedMoves(
  hand: ChartHand,
  upCard: number,
  rules: TableRules,
): ReadonlyArray<PlayMove> {
  const counts = unseenCounts(rules.deckCount, [upCard]);
  const totals = new Map<PlayMove, number>();
  for (const cards of twoCardHands(hand)) {
    const ways = dealtWays(cards, counts);
    const values = moveValues(cards, hand.kind === "pair", upCard, rules);
    for (const [move, value] of values) {
      totals.set(move, (totals.get(move) ?? 0) + ways * value);
    }
  }
  return [...totals]
    .sort(([, first], [, second]) => second - first)
    .map(([move]) => move);
}

/** The basic strategy chart for a table's rules. */
export function strategyChart(rules: TableRules): ReadonlyArray<ChartRow> {
  return CHART_HANDS.map((hand) => ({
    ...hand,
    moves: UP_CARD_VALUES.map((upCard) => rankedMoves(hand, upCard, rules)),
  }));
}

/**
 * Where the hand `seat` is deciding on stands on the chart, or null when it
 * isn't playing one. A pair that can't split counts as its total.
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
  if (actions.includes("split")) {
    return { hand: { kind: "pair", value: cardValue(firstCard) }, upCardValue };
  }
  const { total, soft } = handValue(hand.cards);
  return { hand: { kind: soft ? "soft" : "hard", value: total }, upCardValue };
}

/**
 * Basic strategy's pick of the `actions` the seat can take now, or null when
 * it has nothing to decide. It never takes insurance or even money, which
 * lose more than they win unless you count cards.
 */
export function bestAction(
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
  const move = rankedMoves(spot.hand, spot.upCardValue, table.rules).find(
    (each) => actions.includes(each),
  );
  return move === undefined ? null : { type: move };
}

/** How a player's own decisions compare with basic strategy. */
export type StrategyStats = {
  readonly decisions: number;
  /** The decisions that were basic strategy's pick. */
  readonly best: number;
};

export const NO_STRATEGY_STATS: StrategyStats = { decisions: 0, best: 0 };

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
  const best = bestAction(table, seat, actions);
  if (best === null) {
    return stats;
  }
  return {
    decisions: stats.decisions + 1,
    best: stats.best + (isSameAction(action, best) ? 1 : 0),
  };
}
