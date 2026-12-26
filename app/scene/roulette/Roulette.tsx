import { AccountDialog } from "@/account/AccountDialog";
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
      <div
        className="pointer-events-none fixed inset-0 z-10 flex flex-col
          justify-between"
      >
        <div className="flex shrink-0 flex-col">
          <div className="flex items-start justify-between">
            <Wordmark />
            <RouletteCorner />
          </div>
          <div className="flex h-9 items-start">
            <RecentNumbers />
            {/* Stops above the bar and, under `wide`, the row with Repeat over it. */}
            <div
              className="ml-auto flex max-h-[calc(100dvh-12rem)] shrink-0
                flex-col items-end"
            >
              <div className="flex shrink-0 items-start">
                <ReconnectingPlate />
                <PlayersPanel />
              </div>
              <YourBetsPanel />
            </div>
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
