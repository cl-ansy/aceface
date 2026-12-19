import type { PlayerAction } from "@game/blackjack/intents";
import type { LegalAction } from "@game/blackjack/reducer";

export type ActionButton = {
  readonly label: string;
  readonly action: PlayerAction;
};

/** Insurance and even money get one button to take and one to decline. */
function buttonsForAction(type: LegalAction): ReadonlyArray<ActionButton> {
  switch (type) {
    case "insurance":
      return [
        { label: "Insurance", action: { type, take: true } },
        { label: "No insurance", action: { type, take: false } },
      ];
    case "evenMoney":
      return [
        { label: "Even money", action: { type, take: true } },
        { label: "No even money", action: { type, take: false } },
      ];
    case "withdrawBet":
      return [{ label: "Withdraw bet", action: { type } }];
    case "sitOut":
      return [{ label: "Sit out", action: { type } }];
    case "hit":
      return [{ label: "Hit", action: { type } }];
    case "stand":
      return [{ label: "Stand", action: { type } }];
    case "double":
      return [{ label: "Double", action: { type } }];
    case "split":
      return [{ label: "Split", action: { type } }];
    case "surrender":
      return [{ label: "Surrender", action: { type } }];
    case "leave":
      return [];
  }
}

/**
 * One button per legal action. Leave is left out, since LocalTable can't
 * seat the player again until phase 7's lobby.
 */
export function buttonsFor(
  actions: ReadonlyArray<LegalAction>,
): ReadonlyArray<ActionButton> {
  return actions.flatMap(buttonsForAction);
}
