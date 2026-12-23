import type { LegalAction } from "@aceface/engine/blackjack";

/** The actions on a hand, in the order their buttons always stand. */
export const PLAY_ACTIONS = [
  "hit",
  "stand",
  "double",
  "split",
  "surrender",
] as const;
export type PlayAction = (typeof PLAY_ACTIONS)[number];

/** The actions legal less often, so their buttons have less weight. */
export const LESSER_ACTIONS: ReadonlySet<PlayAction> = new Set([
  "split",
  "surrender",
]);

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
  readonly action: PlayAction;
  readonly enabled: boolean;
};

/**
 * A slot for every play action, legal or not, so a button never moves when
 * the actions beside it change.
 */
export function actionSlots(
  actions: ReadonlyArray<LegalAction>,
): ReadonlyArray<ActionSlot> {
  return PLAY_ACTIONS.map((action) => ({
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
