import { useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import type { StoppedStatus } from "@/connection/TableConnection";
import { MAIN_TABLE } from "@/connection/tablePath";
import { focusBar } from "@/lib/barFocus";
import { NoticeRow } from "@/scene/common/hud/NoticeRow";
import { TABLE_ITEM_LABELS } from "@/scene/common/panels/tableText";
import type { SideAction } from "@/scene/common/hud/sideAction";
import { accountDialogAtom } from "@/state/accountAtoms";
import { switchTableAtom } from "@/state/switching";
import { connectionStatusAtom, reconnectAtom } from "@/state/table";

type StoppedText = {
  readonly title: string;
  readonly reason: string;
  readonly button: string;
};

export const STOPPED_TEXT: Readonly<Record<StoppedStatus, StoppedText>> = {
  tableFull: {
    title: "The table is full",
    reason: "Try again in a few minutes.",
    button: "Try again",
  },
  tableMissing: {
    title: "There’s no table here",
    reason: "The code may be wrong, or the table closed after everyone left.",
    button: TABLE_ITEM_LABELS[MAIN_TABLE],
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
};

/** In place of the seat's controls: why you're not at the table, and what to do about it. */
export function StoppedNotice({
  stopped,
  sideActions,
}: {
  stopped: StoppedStatus;
  /** On a phone: playing as a guest while you're signed out, or other tables while this one is full. */
  sideActions: ReadonlyArray<SideAction>;
}) {
  const isTrying = useAtomValue(connectionStatusAtom) !== stopped;
  const reconnect = useSetAtom(reconnectAtom);
  const switchTable = useSetAtom(switchTableAtom);
  const setAccountDialogOpen = useSetAtom(accountDialogAtom);
  const { reason, button } = STOPPED_TEXT[stopped];
  return (
    <NoticeRow
      sideActions={sideActions}
      text={<p role="alert">{isTrying ? "Trying again…" : reason}</p>}
    >
      <Button
        disabled={isTrying}
        onClick={() => {
          if (stopped === "signedOut") {
            setAccountDialogOpen(true);
            return;
          }
          if (stopped === "tableMissing") {
            switchTable(MAIN_TABLE);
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
