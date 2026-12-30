import { AccountDialog } from "@/account/AccountDialog";
import { SavePrompt } from "@/account/SavePrompt";
import Wordmark from "@/scene/common/hud/Wordmark";
import BlackjackScene from "@/scene/blackjack/BlackjackScene";
import { BlackjackMenu } from "@/scene/blackjack/panels/BlackjackMenu";
import CheatSheet from "@/scene/blackjack/panels/CheatSheet";
import { BarStandIn } from "@/scene/common/hud/BarStandIn";
import { ConnectingNotice } from "@/scene/common/hud/ConnectingNotice";
import RulesDialog from "@/scene/blackjack/panels/RulesDialog";
import TableCorner from "@/scene/blackjack/panels/TableCorner";
import { TableDialog } from "@/scene/common/panels/TableDialog";
import { scene, ui } from "@/scene/ui";

/**
 * The HUD lies over the canvas and lets pointer events through, so a camera
 * drag can start anywhere but on a panel. What hangs from the corner shrinks
 * to stay above the bar.
 */
export default function Blackjack() {
  return (
    <>
      <div
        className="pointer-events-none fixed inset-0 z-10 flex flex-col
          justify-end"
      >
        <div className="flex shrink-0 items-start justify-between">
          <BlackjackMenu />
          <Wordmark />
          <TableCorner />
        </div>
        <SavePrompt />
        <div className="min-h-0 flex-1">
          <CheatSheet />
        </div>
        <ui.Out />
        <BarStandIn className="max-wide:pt-13" />
        <ConnectingNotice />
        <RulesDialog />
        <AccountDialog />
        <TableDialog />
      </div>
      <scene.In>
        <BlackjackScene />
      </scene.In>
    </>
  );
}
