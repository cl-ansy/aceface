import { PLAY_ACTION_LABELS } from "@/scene/blackjack/bar/actionSlots";
import type { BarState } from "@/scene/blackjack/bar/barState";
import { TABLE_KEYS } from "@/scene/blackjack/bar/shortcuts";
import type { SideAction } from "@/scene/common/hud/sideAction";
import {
  BACK_TO_LOBBY,
  LOBBY,
  TABLE_DIALOG_LABELS,
} from "@/scene/common/panels/tableText";

export type SideHandlers = {
  readonly playAsGuest: () => void;
  readonly declareBankruptcy: () => void;
  readonly surrender: () => void;
  readonly clearBet: () => void;
  readonly openLobby: () => void;
  readonly openLobbies: () => void;
};

/** What's beside Leave, which has the second place to itself while it's there. */
export function sideActions(
  state: BarState,
  {
    canSend,
    canSwitchTable,
    hasAccount,
    isTrying,
    hasChips,
    isSurrenderBest,
    handlers,
  }: {
    readonly canSend: boolean;
    readonly canSwitchTable: boolean;
    readonly hasAccount: boolean;
    /** Whether a stopped connection is trying again. */
    readonly isTrying: boolean;
    readonly hasChips: boolean;
    readonly isSurrenderBest: boolean;
    readonly handlers: SideHandlers;
  },
): ReadonlyArray<SideAction> {
  const findLobby: SideAction = {
    label: TABLE_DIALOG_LABELS.lobbies,
    disabled: false,
    onClick: handlers.openLobbies,
  };
  // First wherever it is, so it doesn't move from one state to the next.
  const backToLobby: ReadonlyArray<SideAction> = hasAccount
    ? [
        {
          label: BACK_TO_LOBBY,
          disabled: !canSwitchTable,
          onClick: handlers.openLobby,
        },
      ]
    : [];
  switch (state.kind) {
    case "stopped":
      if (state.offersTables) {
        return [
          findLobby,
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
      return [
        ...(state.isSeated ? [] : backToLobby),
        ...(state.bankruptcy === "open"
          ? [
              {
                label: "Bankruptcy",
                disabled: !canSend,
                onClick: handlers.declareBankruptcy,
              },
            ]
          : []),
      ];
    case "seatsTaken":
      // Lobby is the main key.
      return [findLobby];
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
      return backToLobby;
    case "betPlaced":
    case "offer":
      return [];
  }
}
