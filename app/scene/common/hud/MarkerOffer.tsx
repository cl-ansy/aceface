import { useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { formatCredits } from "@/lib/currency";
import { NoticeRow } from "@/scene/common/hud/NoticeRow";
import type { SideAction } from "@/scene/common/hud/sideAction";
import { MARKER_KEY } from "@/scene/common/hud/tableKeys";
import { accountAtom, accountDialogAtom } from "@/state/accountAtoms";
import { heldSeatAtom } from "@/state/game";

import { STARTING_GRANT_CENTS } from "../../../../apiContract.ts";

const TAKE_MARKER = "Take marker";

/** In place of the bet while you're broke: a marker to take, or for a guest an account to save first. */
export function MarkerOffer({
  disabled,
  sideActions,
  onTake,
}: {
  /** Whether the marker's key is off. */
  disabled: boolean;
  /** Bankruptcy, on a phone while it's offered. */
  sideActions: ReadonlyArray<SideAction>;
  onTake: () => void;
}) {
  const isGuest = useAtomValue(accountAtom)?.email === null;
  const isSeated = useAtomValue(heldSeatAtom) !== null;
  const setAccountDialog = useSetAtom(accountDialogAtom);
  if (isGuest) {
    return (
      <NoticeRow
        sideActions={[
          ...sideActions,
          { label: TAKE_MARKER, letter: MARKER_KEY, disabled, onClick: onTake },
        ]}
        text={
          // The credits wait until no table has the guest's money.
          <p>
            Create an account to get back to{" "}
            {formatCredits(STARTING_GRANT_CENTS)}
            {isSeated && " once you leave"}.
          </p>
        }
      >
        <Button onClick={() => setAccountDialog(true)}>Create account</Button>
      </NoticeRow>
    );
  }
  return (
    <NoticeRow sideActions={sideActions}>
      <Button shortcut={MARKER_KEY} disabled={disabled} onClick={onTake}>
        {TAKE_MARKER}
      </Button>
    </NoticeRow>
  );
}
