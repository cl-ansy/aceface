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

/** What saving the account does for a broke guest. The credits wait until no table has their money. */
function saveText(hasDebt: boolean, isSeated: boolean): string {
  const credits = formatCredits(STARTING_GRANT_CENTS);
  if (isSeated) {
    return hasDebt
      ? `Or save your account to clear your debt, then leave to reach ${formatAmount(STARTING_GRANT_CENTS)}.`
      : `Or save your account to get back to ${credits} once you leave.`;
  }
  return hasDebt
    ? `Or save your account to clear your debt and get back to ${credits}.`
    : `Or save your account to get back to ${credits}.`;
}

/** In place of the bet while you're broke: a marker to take, an account to save for a guest, and how to get to bankruptcy. */
export function MarkerOffer({
  disabled,
  bankruptcy,
  sideActions,
  onTake,
}: {
  disabled: boolean;
  bankruptcy: BankruptcyOffer;
  /** Bankruptcy, on a phone while it's offered. */
  sideActions: ReadonlyArray<SideAction>;
  onTake: () => void;
}) {
  const isGuest = useAtomValue(accountAtom)?.email === null;
  const hasDebt = (useAtomValue(debtCentsAtom) ?? 0) > 0;
  const isSeated = useAtomValue(heldSeatAtom) !== null;
  const setAccountDialog = useSetAtom(accountDialogAtom);
  const saveAction: SideAction = {
    label: "Save account",
    disabled: false,
    onClick: () => setAccountDialog(true),
  };
  return (
    <NoticeRow
      sideActions={isGuest ? [...sideActions, saveAction] : sideActions}
      text={
        <p>
          Take a marker for a loan of {formatCredits(MARKER_CENTS)}.
          {isGuest && ` ${saveText(hasDebt, isSeated)}`}
          {!isGuest &&
            bankruptcy === "afterLeaving" &&
            " To declare bankruptcy, leave your seat."}
        </p>
      }
    >
      <Button shortcut={MARKER_KEY} disabled={disabled} onClick={onTake}>
        Take a marker
      </Button>
    </NoticeRow>
  );
}
