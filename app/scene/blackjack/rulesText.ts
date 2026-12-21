import { BLACKJACK_PAYOUT, INSURANCE_PAYOUT } from "@aceface/engine/blackjack";
import type { TableRules } from "@aceface/engine/blackjack";

import { formatAmount, formatCredits } from "@/lib/currency";

export type RulesRow = {
  readonly label: string;
  readonly value: string;
  /** The table's settings this row shows. Empty for a rule every table has. */
  readonly fields: ReadonlyArray<keyof TableRules>;
};

export type RulesGroup = {
  readonly title: string;
  readonly rows: ReadonlyArray<RulesRow>;
};

/** A table sign: the dealer's rule, which stays on a phone, then the rest. */
export type RulesPlacard = {
  readonly dealer: string;
  readonly details: ReadonlyArray<string>;
};

const MS_PER_SECOND = 1000;
const MAX_PAYOUT_DENOMINATOR = 10;
const PERCENT = 100;

const DOUBLE_ON: Readonly<Record<TableRules["doubleOn"], string>> = {
  anyTwo: "Any first two cards",
  nineToEleven: "First two cards totaling 9, 10 or 11",
  tenToEleven: "First two cards totaling 10 or 11",
};

const SURRENDER: Readonly<Record<TableRules["surrender"], string>> = {
  none: "Not offered",
  late: "Late, after the dealer checks for blackjack, for half your bet back",
};

const PENETRATION_WORDS: ReadonlyMap<number, string> = new Map([
  [0.5, "halfway"],
  [0.75, "three quarters"],
]);

/** "3 to 2" for 1.5, "2 to 1" for 2. */
function payoutText(payout: number): string {
  for (
    let denominator = 1;
    denominator <= MAX_PAYOUT_DENOMINATOR;
    denominator++
  ) {
    const numerator = payout * denominator;
    if (Number.isInteger(numerator)) {
      return `${numerator} to ${denominator}`;
    }
  }
  throw new Error(`No short ratio for a payout of ${payout}`);
}

function deckText(deckCount: number): string {
  return deckCount === 1 ? "1 deck" : `${deckCount} decks`;
}

function secondsText(ms: number): string {
  return `${ms / MS_PER_SECOND} seconds`;
}

function yesNo(allowed: boolean): string {
  return allowed ? "Yes" : "No";
}

function penetrationText(penetration: number): string {
  const words =
    PENETRATION_WORDS.get(penetration) ??
    `${Math.round(penetration * PERCENT)}% of the way`;
  return `About ${words} in`;
}

function placardBets(rules: TableRules): string {
  const min = formatAmount(rules.minBetCents);
  return rules.maxBetCents === null
    ? `Bets from ${min}`
    : `Bets ${min} to ${formatAmount(rules.maxBetCents)}`;
}

function betLimitsText(rules: TableRules): string {
  return rules.maxBetCents === null
    ? `${formatAmount(rules.minBetCents)} minimum, no maximum`
    : `${formatAmount(rules.minBetCents)} to ${formatCredits(rules.maxBetCents)}`;
}

export function rulesPlacard(rules: TableRules): RulesPlacard {
  return {
    dealer: rules.dealerHitsSoft17
      ? "Dealer hits soft 17"
      : "Dealer stands on soft 17",
    details: [
      `Blackjack pays ${payoutText(BLACKJACK_PAYOUT)}`,
      `${deckText(rules.deckCount)} · ${placardBets(rules)}`,
    ],
  };
}

/** Every rule of the table, with the fixed ones players ask about. */
export function rulesSummary(rules: TableRules): ReadonlyArray<RulesGroup> {
  return [
    {
      title: "The dealer",
      rows: [
        {
          label: "Soft 17",
          value: rules.dealerHitsSoft17 ? "Hits" : "Stands",
          fields: ["dealerHitsSoft17"],
        },
        {
          label: "Blackjack",
          value: `Pays ${payoutText(BLACKJACK_PAYOUT)}`,
          fields: [],
        },
        {
          label: "Peek",
          value: "Checks for blackjack under an ace or a ten",
          fields: [],
        },
        {
          label: "Shoe",
          value: deckText(rules.deckCount),
          fields: ["deckCount"],
        },
        {
          label: "Cut card",
          value: penetrationText(rules.penetration),
          fields: ["penetration"],
        },
      ],
    },
    {
      title: "Doubling",
      rows: [
        {
          label: "Double on",
          value: DOUBLE_ON[rules.doubleOn],
          fields: ["doubleOn"],
        },
        {
          label: "After a split",
          value: yesNo(rules.doubleAfterSplit),
          fields: ["doubleAfterSplit"],
        },
        { label: "For less", value: "No", fields: [] },
      ],
    },
    {
      title: "Splitting",
      rows: [
        {
          label: "Split up to",
          value: `${rules.maxSplitHands} hands`,
          fields: ["maxSplitHands"],
        },
        {
          label: "Resplit aces",
          value: yesNo(rules.resplitAces),
          fields: ["resplitAces"],
        },
        {
          label: "Hit split aces",
          value: yesNo(rules.hitSplitAces),
          fields: ["hitSplitAces"],
        },
      ],
    },
    {
      title: "Surrender and insurance",
      rows: [
        {
          label: "Surrender",
          value: SURRENDER[rules.surrender],
          fields: ["surrender"],
        },
        {
          label: "Insurance",
          value: `Half your bet against an ace, pays ${payoutText(INSURANCE_PAYOUT)}`,
          fields: [],
        },
        {
          label: "Even money",
          value: "Offered on your blackjack against an ace",
          fields: [],
        },
      ],
    },
    {
      title: "Bets and timing",
      rows: [
        {
          label: "Bets",
          value: betLimitsText(rules),
          fields: ["minBetCents", "maxBetCents"],
        },
        {
          label: "Betting",
          value: `${secondsText(rules.bettingWindowMs)} from the first bet`,
          fields: ["bettingWindowMs"],
        },
        {
          label: "Insurance offer",
          value: `${secondsText(rules.insuranceWindowMs)}, then declined`,
          fields: ["insuranceWindowMs"],
        },
        {
          label: "Your turn",
          value: `${secondsText(rules.turnTimeoutMs)}, then you stand`,
          fields: ["turnTimeoutMs"],
        },
      ],
    },
  ];
}
