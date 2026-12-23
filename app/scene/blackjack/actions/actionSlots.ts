import type { LegalAction } from "@aceface/engine/blackjack";

/** The actions in the bar, in the order their buttons always stand. */
const BAR_ACTIONS = ["hit", "stand", "double", "split"] as const;
export type BarAction = (typeof BAR_ACTIONS)[number];

/** Every action on a hand. Surrender is a side action, out of the row. */
export const PLAY_ACTIONS = [...BAR_ACTIONS, "surrender"] as const;
export type PlayAction = (typeof PLAY_ACTIONS)[number];

export const PLAY_ACTION_LABELS: Readonly<Record<PlayAction, string>> = {
  hit: "Hit",
  stand: "Stand",
  double: "Double",
  split: "Split",
  surrender: "Surrender",
};

export const PLAY_ACTION_KEYS: Readonly<Record<PlayAction, string>> = {
  hit: "H",
  stand: "S",
  double: "D",
  split: "P",
  surrender: "R",
};

export type Offer = "insurance" | "evenMoney";

export const OFFER_QUESTIONS: Readonly<Record<Offer, string>> = {
  insurance: "Insurance?",
  evenMoney: "Even money?",
};

export const OFFER_KEYS = { take: "I", decline: "N" } as const;

export type ActionSlot = {
  readonly action: BarAction;
  readonly enabled: boolean;
};

/**
 * A slot for every action in the bar, legal or not, so a button never moves when
 * the actions beside it change.
 */
export function actionSlots(
  actions: ReadonlyArray<LegalAction>,
): ReadonlyArray<ActionSlot> {
  return BAR_ACTIONS.map((action) => ({
    action,
    enabled: actions.includes(action),
  }));
}

/** Insurance or even money, whichever the dealer's ace offers you now. */
export function offerFor(actions: ReadonlyArray<LegalAction>): Offer | null {
  if (actions.includes("evenMoney")) {
    return "evenMoney";
  }
  return actions.includes("insurance") ? "insurance" : null;
}
