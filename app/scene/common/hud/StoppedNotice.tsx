import { useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { isLobbyRefusal } from "@/connection/TableConnection";
import type { StoppedStatus } from "@/connection/TableConnection";
import { focusBar } from "@/lib/barFocus";
import { NoticeRow } from "@/scene/common/hud/NoticeRow";
import { LOBBY } from "@/scene/common/panels/tableText";
import type { SideAction } from "@/scene/common/hud/sideAction";
import { accountDialogAtom } from "@/state/accountAtoms";
import { switchTableAtom } from "@/state/switching";
import { placeStatusAtom, reconnectAtom } from "@/state/lobby";

type StoppedText = {
  readonly title: string;
  readonly reason: string;
  readonly button: string;
};

const JOIN_ANY_LOBBY = "Join any lobby";

export const STOPPED_TEXT: Readonly<Record<StoppedStatus, StoppedText>> = {
  lobbyFull: {
    title: "This lobby is full",
    reason: "Join another one, or come back in a few minutes.",
    button: JOIN_ANY_LOBBY,
  },
  lobbyGone: {
    title: "There’s no lobby here",
    reason: "The code may be wrong, or the lobby has closed.",
    button: JOIN_ANY_LOBBY,
  },
  tableFull: {
    title: "The table is full",
    reason: "Try again in a few minutes.",
    button: "Try again",
  },
  tableMissing: {
    title: "There’s no table here",
    reason: "The code may be wrong, or the table has closed.",
    button: LOBBY,
  },
  openedElsewhere: {
    title: "You’re playing in another tab",
    reason: "You can only play in one at a time.",
    button: "Play here",
  },
  checkFailed: {
    title: "We couldn’t let you in",
    reason:
      "We couldn’t check that you’re not a robot. Turn off any ad blocker, or try another browser.",
    button: "Try again",
  },
  unsupportedBrowser: {
    title: "We couldn’t let you in",
    reason:
      "Your browser is blocking cookies or is too old. Allow cookies here, or try another browser.",
    button: "Try again",
  },
  signedOut: {
    title: "You’re signed out",
    reason: "Sign in for your credits, or play as a guest with new ones.",
    button: "Sign in",
  },
  banned: {
    title: "You’re banned",
    reason: "You can’t play on Gambaly. Your credits are kept.",
    button: "Try again",
  },
  removed: {
    title: "You were removed from your seat",
    reason:
      "An admin took you out of it. Your credits are safe, and a hand in play is paid when the round ends.",
    button: "Back to table",
  },
};

/** In place of the seat's controls or the lobby's list: why you're not there, and what to do about it. */
export function StoppedNotice({
  stopped,
  reason = STOPPED_TEXT[stopped].reason,
  sideActions,
  isFlush,
  variant = "main",
}: {
  stopped: StoppedStatus;
  /** In place of what a table says. */
  reason?: string;
  /** Playing as a guest while you're signed out, or the list of lobbies when one turns you away. */
  sideActions: ReadonlyArray<SideAction>;
  isFlush?: boolean;
  /** The key's, which is plain when another on the screen is the main one. */
  variant?: "main" | "side";
}) {
  const isTrying = useAtomValue(placeStatusAtom) !== stopped;
  const reconnect = useSetAtom(reconnectAtom);
  const switchTable = useSetAtom(switchTableAtom);
  const setAccountDialogOpen = useSetAtom(accountDialogAtom);
  const { button } = STOPPED_TEXT[stopped];
  return (
    <NoticeRow
      sideActions={sideActions}
      isFlush={isFlush}
      text={<p role="alert">{isTrying ? "Trying again…" : reason}</p>}
    >
      <Button
        variant={variant}
        disabled={isTrying}
        onClick={() => {
          if (stopped === "signedOut") {
            setAccountDialogOpen(true);
            return;
          }
          // In no lobby, that's any with room.
          if (stopped === "tableMissing" || isLobbyRefusal(stopped)) {
            switchTable(null);
            return;
          }
          reconnect();
          focusBar();
        }}
      >
        {button}
      </Button>
    </NoticeRow>
  );
}
