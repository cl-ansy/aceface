import { LuX } from "react-icons/lu";

import { PLAY_ACTION_LABELS } from "@/scene/blackjack/bar/actionSlots";
import type { BarState } from "@/scene/blackjack/bar/barState";
import { TABLE_KEYS } from "@/scene/blackjack/bar/shortcuts";
import type { SideAction } from "@/scene/common/hud/sideAction";

export type SideHandlers = {
  readonly playAsGuest: () => void;
  readonly declareBankruptcy: () => void;
  readonly surrender: () => void;
  readonly clearBet: () => void;
};

/** What's beside Leave, which has the second place to itself while it's there. */
export function sideActions(
  state: BarState,
  {
    canSend,
    isTrying,
    hasChips,
    isSurrenderHinted,
    handlers,
  }: {
    readonly canSend: boolean;
    /** Whether a stopped connection is trying again. */
    readonly isTrying: boolean;
    readonly hasChips: boolean;
    readonly isSurrenderHinted: boolean;
    readonly handlers: SideHandlers;
  },
): ReadonlyArray<SideAction> {
  switch (state.kind) {
    case "stopped":
      return state.stopped === "signedOut"
        ? [
            {
              label: "Play as a guest",
              disabled: isTrying,
              onClick: handlers.playAsGuest,
            },
          ]
        : [];
    case "broke":
      return state.bankruptcy === "open"
        ? [
            {
              label: "Bankruptcy",
              disabled: !canSend,
              onClick: handlers.declareBankruptcy,
            },
          ]
        : [];
    case "buildingBet":
      return hasChips
        ? [
            {
              label: "Clear",
              Icon: LuX,
              disabled: false,
              onClick: handlers.clearBet,
            },
          ]
        : [];
    case "playing":
      return state.canSurrender
        ? [
            {
              label: PLAY_ACTION_LABELS.surrender,
              letter: TABLE_KEYS.surrender,
              disabled: !canSend,
              isHinted: isSurrenderHinted,
              onClick: handlers.surrender,
            },
          ]
        : [];
    case "moneyElsewhere":
    case "noSeat":
    case "betPlaced":
    case "offer":
      return [];
  }
}
