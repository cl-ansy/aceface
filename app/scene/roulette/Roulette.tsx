import { AccountDialog } from "@/account/AccountDialog";
import { SavePrompt } from "@/account/SavePrompt";
import Canvas from "@/scene/Canvas";
import CanvasErrorBoundary from "@/scene/CanvasErrorBoundary";
import { ConnectingNotice } from "@/scene/common/hud/ConnectingNotice";
import { ReconnectingPlate } from "@/scene/common/hud/ReconnectingPlate";
import Wordmark from "@/scene/common/hud/Wordmark";
import { TableDialog } from "@/scene/common/panels/TableDialog";
import TableScene from "@/scene/common/scenes/TableScene";
import RouletteControls from "@/scene/roulette/camera/RouletteControls";
import { RecentNumbers } from "@/scene/roulette/hud/RecentNumbers";
import { RouletteCorner } from "@/scene/roulette/hud/RouletteCorner";
import { PlayersDialog, PlayersPanel } from "@/scene/roulette/panels/Players";
import { RouletteRules } from "@/scene/roulette/panels/RouletteRules";
import { SpinHistoryDialog } from "@/scene/roulette/panels/SpinHistory";
import {
  YourBetsDialog,
  YourBetsOverBar,
  YourBetsPanel,
} from "@/scene/roulette/panels/YourBets";
import RouletteScene from "@/scene/roulette/RouletteScene";
import { ui } from "@/scene/ui";

/**
 * The HUD lies over the canvas and lets pointer events through. The outer
 * boundary catches what fails in it, and the inner one keeps it up when only
 * the canvas fails.
 */
export default function Roulette() {
  return (
    <CanvasErrorBoundary>
      <div className="pointer-events-none fixed inset-0 z-10 flex flex-col">
        <div className="flex shrink-0 items-start justify-between">
          <Wordmark />
          <RouletteCorner />
        </div>
        {/* A phone on its side has no room for it over the layout. */}
        <div className="contents [@media(height<480px)]:hidden">
          <SavePrompt />
        </div>
        {/* What's left above the bar's keys. The lists at both sides fit their height to it. */}
        <div className="@container-size flex min-h-0 flex-1 items-start">
          <RecentNumbers />
          <div
            className="ml-auto flex max-h-[calc(100cqh-1rem)] shrink-0 flex-col
              items-end"
          >
            <div className="flex shrink-0 items-start">
              <ReconnectingPlate />
              <PlayersPanel />
            </div>
            <YourBetsPanel />
          </div>
        </div>
        <YourBetsOverBar />
        <ui.Out />
        <ConnectingNotice />
        <RouletteRules />
        <YourBetsDialog />
        <PlayersDialog />
        <SpinHistoryDialog />
        <AccountDialog />
        <TableDialog />
      </div>
      <CanvasErrorBoundary>
        <Canvas>
          <TableScene controls={<RouletteControls />}>
            <RouletteScene />
          </TableScene>
        </Canvas>
      </CanvasErrorBoundary>
    </CanvasErrorBoundary>
  );
}
