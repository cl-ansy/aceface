import { PLAY_ACTION_LABELS } from "@/scene/blackjack/bar/actionSlots";
import type { BarState } from "@/scene/blackjack/bar/barState";
import { TABLE_KEYS } from "@/scene/blackjack/bar/shortcuts";
import { LOBBY, NEW_TABLE } from "@/scene/common/panels/tableText";

export type SideAction = {
  readonly label: string;
  readonly letter?: string;
  readonly disabled: boolean;
  /** Basic strategy's pick, while hints are on. */
  readonly isBest?: boolean;
  readonly onClick: () => void;
};

export type SideHandlers = {
  readonly playAsGuest: () => void;
  readonly declareBankruptcy: () => void;
  readonly surrender: () => void;
  readonly clearBet: () => void;
  readonly openLobby: () => void;
  readonly openNewTable: () => void;
};

/** What's beside Leave, which has the second place to itself while it's there. */
export function sideActions(
  state: BarState,
  {
    canSend,
    isTrying,
    hasChips,
    isSurrenderBest,
    handlers,
  }: {
    readonly canSend: boolean;
    /** Whether a stopped connection is trying again. */
    readonly isTrying: boolean;
    readonly hasChips: boolean;
    readonly isSurrenderBest: boolean;
    readonly handlers: SideHandlers;
  },
): ReadonlyArray<SideAction> {
  const newTable: SideAction = {
    label: NEW_TABLE,
    disabled: false,
    onClick: handlers.openNewTable,
  };
  switch (state.kind) {
    case "stopped":
      if (state.offersTables) {
        return [
          newTable,
          { label: LOBBY, disabled: false, onClick: handlers.openLobby },
        ];
      }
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
    case "seatsTaken":
      // Lobby is the main key.
      return [newTable];
    case "buildingBet":
      return hasChips
        ? [{ label: "Clear", disabled: false, onClick: handlers.clearBet }]
        : [];
    case "playing":
      return state.canSurrender
        ? [
            {
              label: PLAY_ACTION_LABELS.surrender,
              letter: TABLE_KEYS.surrender,
              disabled: !canSend,
              isBest: isSurrenderBest,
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
