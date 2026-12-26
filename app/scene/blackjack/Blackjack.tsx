import { useAtomValue } from "jotai";

import { AccountDialog } from "@/account/AccountDialog";
import { SavePrompt } from "@/account/SavePrompt";
import Canvas from "@/scene/Canvas";
import CanvasErrorBoundary from "@/scene/CanvasErrorBoundary";
import TableControls from "@/scene/common/controls/TableControls";
import Wordmark from "@/scene/common/hud/Wordmark";
import TableScene from "@/scene/common/scenes/TableScene";
import { seatHomeAzimuth } from "@/scene/blackjack/badges/anchors";
import BlackjackScene from "@/scene/blackjack/BlackjackScene";
import CheatSheet from "@/scene/blackjack/panels/CheatSheet";
import { ConnectingNotice } from "@/scene/blackjack/ConnectingNotice";
import RulesDialog from "@/scene/blackjack/panels/RulesDialog";
import TableCorner from "@/scene/blackjack/panels/TableCorner";
import { TableDialog } from "@/scene/blackjack/panels/TableDialog";
import { ui } from "@/scene/ui";
import { yourSeatAtom } from "@/state/blackjackAtoms";

/**
 * The HUD lies over the canvas and lets pointer events through, so a camera
 * drag can start anywhere but on a panel. What hangs from the corner shrinks
 * to stay above the bar.
 */
function Game() {
  const yourSeat = useAtomValue(yourSeatAtom);
  return (
    <>
      <div
        className="pointer-events-none fixed inset-0 z-10 flex flex-col
          justify-end"
      >
        <div className="flex shrink-0 items-start justify-between">
          <Wordmark />
          <TableCorner />
        </div>
        <SavePrompt />
        <div className="min-h-0 flex-1">
          <CheatSheet />
        </div>
        <ui.Out />
        <ConnectingNotice />
        <RulesDialog />
        <AccountDialog />
        <TableDialog />
      </div>
      <CanvasErrorBoundary>
        <Canvas>
          <TableScene
            controls={
              <TableControls
                homeAzimuth={
                  yourSeat === undefined ? undefined : seatHomeAzimuth(yourSeat)
                }
              />
            }
          >
            <BlackjackScene />
          </TableScene>
        </Canvas>
      </CanvasErrorBoundary>
    </>
  );
}

/**
 * The outer boundary catches what fails in the HUD. The inner one keeps the
 * HUD up when only the canvas fails, such as with no WebGL.
 */
export default function Blackjack() {
  return (
    <CanvasErrorBoundary>
      <Game />
    </CanvasErrorBoundary>
  );
}
