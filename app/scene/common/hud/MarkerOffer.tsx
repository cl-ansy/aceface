import { useAtomValue, useSetAtom } from "jotai";

import { MARKER_CENTS } from "@aceface/engine";

import { Button } from "@/components/ui/Button";
import { formatAmount, formatCredits } from "@/lib/currency";
import { NoticeRow } from "@/scene/common/hud/NoticeRow";
import type { SideAction } from "@/scene/common/hud/sideAction";
import { MARKER_KEY } from "@/scene/common/hud/tableKeys";
import { accountAtom, accountDialogAtom } from "@/state/accountAtoms";
import type { BankruptcyOffer } from "@/state/debt";
import { heldSeatAtom } from "@/state/game";
import { debtCentsAtom } from "@/state/wallet";

import { STARTING_GRANT_CENTS } from "../../../../apiContract.ts";

const TAKE_MARKER = "Take a marker";

/** What a broke guest can do. The credits for saving wait until no table has their money. */
function guestText(hasDebt: boolean, isSeated: boolean): string {
  const credits = formatCredits(STARTING_GRANT_CENTS);
  const marker = `Or take a marker for a loan of ${formatAmount(MARKER_CENTS)}.`;
  if (isSeated) {
    return hasDebt
      ? `Create an account to clear your debt, then leave to reach ${credits}. ${marker}`
      : `Create an account to get back to ${credits} once you leave. ${marker}`;
  }
  return hasDebt
    ? `Create an account to clear your debt and get back to ${credits}. ${marker}`
    : `Create an account to get back to ${credits}. ${marker}`;
}

/** In place of the bet while you're broke: a marker to take and how to get to bankruptcy, or for a guest an account to save first. */
export function MarkerOffer({
  disabled,
  bankruptcy,
  sideActions,
  onTake,
}: {
  /** Whether the marker's key is off. */
  disabled: boolean;
  bankruptcy: BankruptcyOffer;
  /** On a phone, the lobby while you have no seat and Bankruptcy while it's offered. */
  sideActions: ReadonlyArray<SideAction>;
  onTake: () => void;
}) {
  const isGuest = useAtomValue(accountAtom)?.email === null;
  const hasDebt = (useAtomValue(debtCentsAtom) ?? 0) > 0;
  const isSeated = useAtomValue(heldSeatAtom) !== null;
  const setAccountDialog = useSetAtom(accountDialogAtom);
  if (isGuest) {
    return (
      <NoticeRow
        sideActions={[
          ...sideActions,
          { label: TAKE_MARKER, letter: MARKER_KEY, disabled, onClick: onTake },
        ]}
        text={<p>{guestText(hasDebt, isSeated)}</p>}
      >
        <Button onClick={() => setAccountDialog(true)}>Create account</Button>
      </NoticeRow>
    );
  }
  return (
    <NoticeRow
      sideActions={sideActions}
      text={
        <p>
          Take a marker for a loan of {formatCredits(MARKER_CENTS)}.
          {bankruptcy === "afterLeaving" &&
            " To declare bankruptcy, leave your seat."}
        </p>
      }
    >
      <Button shortcut={MARKER_KEY} disabled={disabled} onClick={onTake}>
        {TAKE_MARKER}
      </Button>
    </NoticeRow>
  );
}
