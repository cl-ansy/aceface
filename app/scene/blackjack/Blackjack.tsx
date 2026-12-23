import { useAtomValue } from "jotai";

import { AccountDialog } from "@/account/AccountDialog";
import { SavePrompt } from "@/account/SavePrompt";
import Canvas from "@/scene/Canvas";
import CanvasErrorBoundary from "@/scene/CanvasErrorBoundary";
import TableScene from "@/scene/common/scenes/TableScene";
import BlackjackScene from "@/scene/blackjack/BlackjackScene";
import CheatSheet from "@/scene/blackjack/CheatSheet";
import { ConnectingNotice } from "@/scene/blackjack/ConnectingNotice";
import { seatHomeAzimuth } from "@/scene/blackjack/layout";
import RulesDialog from "@/scene/blackjack/RulesDialog";
import TableCorner from "@/scene/blackjack/TableCorner";
import TableMenu from "@/scene/blackjack/TableMenu";
import { ui } from "@/scene/ui";
import { yourSeatAtom } from "@/state/blackjackAtoms";

/**
 * The HUD lies over the canvas and lets pointer events through, so a camera
 * drag can start anywhere but on a bar. Its padding clears a phone's notch
 * and toolbars.
 */
export default function Blackjack() {
  const yourSeat = useAtomValue(yourSeatAtom);
  return (
    <>
      <div
        className="pointer-events-none fixed inset-0 z-10 flex flex-col
          pt-[max(0.75rem,env(safe-area-inset-top))]
          pr-[max(0.75rem,env(safe-area-inset-right))]
          pb-[max(0.75rem,env(safe-area-inset-bottom))]
          pl-[max(0.75rem,env(safe-area-inset-left))]"
      >
        <div className="relative flex min-h-0 flex-1 flex-col justify-end gap-2">
          <div className="absolute inset-x-0 top-0 flex flex-col gap-2">
            {/* When a phone hasn't the width for both, the placard's text wraps,
                and then the placard goes below the corner. */}
            <div
              className="flex flex-row-reverse items-start justify-between gap-2
                max-sm:flex-wrap"
            >
              <TableCorner />
              <RulesDialog />
            </div>
            <SavePrompt />
          </div>
          {/* On a phone the collapsed cheat sheet shares the menu button's row. */}
          <div
            className="flex min-h-0 flex-1 flex-col justify-end gap-2
              max-sm:has-data-collapsed:flex-row-reverse
              max-sm:has-data-collapsed:items-end
              max-sm:has-data-collapsed:justify-between"
          >
            <CheatSheet />
            <TableMenu />
          </div>
          <ui.Out />
        </div>
        <ConnectingNotice />
        <AccountDialog />
      </div>
      <CanvasErrorBoundary>
        <Canvas>
          <TableScene
            homeAzimuth={
              yourSeat === undefined ? undefined : seatHomeAzimuth(yourSeat)
            }
          >
            <BlackjackScene />
          </TableScene>
        </Canvas>
      </CanvasErrorBoundary>
    </>
  );
}
