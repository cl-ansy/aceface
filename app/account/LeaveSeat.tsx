import { useEffect, useEffectEvent, useState } from "react";
import type { ReactNode } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { DialogDescription, DialogError } from "@/components/ui/Dialog";
import { SWITCH_OBSTACLE_TEXT } from "@/scene/common/panels/tableText";
import { heldSeatAtom } from "@/state/game";
import { sendActionAtom, sentMessageAtom } from "@/state/sending";
import {
  canSwitchTableAtom,
  isSeatInTheWayAtom,
  SWITCH_TIMEOUT_MS,
  switchObstacleAtom,
  tableSwitchAtom,
} from "@/state/switching";
import { connectionStatusAtom, leftSeatAtom } from "@/state/table";

const LEAVING = "Leaving…";
const WAITING = "Waiting…";
const AWAITING_CREDITS = "You’ve left your seat. Waiting for your credits.";
const LEAVE_FAILED = "You couldn’t leave your seat. Try again.";
const NOT_PAID_BACK =
  "You’ve left your seat, but your credits aren’t back yet. Try again in a moment.";

/** Asks before it leaves your seat for something that can't be done from one. */
export function LeaveSeat({
  text,
  button,
  children,
  onFree,
}: {
  text: string;
  button: string;
  children?: ReactNode;
  /** Called once no seat is in the way, with whether the player is still waiting to go on. */
  onFree?: (isWanted: boolean) => void;
}) {
  const isSeated = useAtomValue(heldSeatAtom) !== null;
  const isInTheWay = useAtomValue(isSeatInTheWayAtom);
  const canLeave = useAtomValue(canSwitchTableAtom);
  const obstacle = useAtomValue(switchObstacleAtom);
  const isOnline = useAtomValue(connectionStatusAtom) === "online";
  const isAnswered = useAtomValue(sentMessageAtom) === null;
  const isSwitching = useAtomValue(tableSwitchAtom)?.status === "leaving";
  const isHandLeft = useAtomValue(leftSeatAtom) !== null;
  const sendAction = useSetAtom(sendActionAtom);
  const [status, setStatus] = useState<"asking" | "leaving" | "failed">(
    isSeated ? "asking" : "leaving",
  );
  if (
    status === "leaving" &&
    (!isOnline || isSwitching || (isSeated && isAnswered))
  ) {
    setStatus("failed");
  }
  const isWaiting =
    status === "leaving" || (status === "asking" && !isSeated && isInTheWay);
  const isUnpaid = status === "failed" && !isSeated;
  // A hand you left takes as long as its round.
  const isAwaitingCredits = isWaiting && !isSeated && !isHandLeft;
  const isOff = isWaiting || !canLeave;

  const reportFree = useEffectEvent(() => onFree?.(status === "leaving"));
  useEffect(() => {
    if (!isInTheWay) {
      reportFree();
    }
  }, [isInTheWay]);

  useEffect(() => {
    if (!isAwaitingCredits) {
      return undefined;
    }
    const timer = setTimeout(() => setStatus("failed"), SWITCH_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [isAwaitingCredits]);

  function label(): string {
    if (isWaiting) {
      return isSeated ? LEAVING : WAITING;
    }
    return isUnpaid ? "Try again" : button;
  }

  function leave() {
    if (isOff) {
      return;
    }
    setStatus("leaving");
    if (isSeated) {
      sendAction({ type: "leave" });
    }
  }

  return (
    <div className="bar:grid-cols-2 bar:items-center mt-2 grid gap-x-2 gap-y-4">
      <div>
        <div className="text-body-large">{children}</div>
        {isUnpaid ? (
          <DialogDescription key="unpaid" role="alert" className="text-error">
            {NOT_PAID_BACK}
          </DialogDescription>
        ) : (
          <DialogDescription key="asking">
            {isWaiting && !isSeated ? AWAITING_CREDITS : text}
          </DialogDescription>
        )}
        {obstacle !== null && (
          <DialogError>{SWITCH_OBSTACLE_TEXT[obstacle]}</DialogError>
        )}
        {obstacle === null && status === "failed" && isSeated && (
          <DialogError>{LEAVE_FAILED}</DialogError>
        )}
        <p role="status" className="sr-only">
          {isWaiting && label()}
        </p>
      </div>
      {/* Not disabled, which would drop its focus. */}
      <Button
        aria-disabled={isOff}
        className="aria-disabled:border-key-main-off-lip
          aria-disabled:bg-key-main-off aria-disabled:text-key-main-off-text
          aria-disabled:pointer-events-none"
        onClick={leave}
      >
        {label()}
      </Button>
    </div>
  );
}
