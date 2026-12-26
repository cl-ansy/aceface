import Canvas from "@/scene/Canvas";
import CanvasErrorBoundary from "@/scene/CanvasErrorBoundary";
import Wordmark from "@/scene/common/hud/Wordmark";
import TableScene from "@/scene/common/scenes/TableScene";
import RouletteControls from "@/scene/roulette/camera/RouletteControls";
import { RecentNumbers } from "@/scene/roulette/hud/RecentNumbers";
import { RouletteCorner } from "@/scene/roulette/hud/RouletteCorner";
import { RouletteRules } from "@/scene/roulette/panels/RouletteRules";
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
          <RecentNumbers />
        </div>
        <ui.Out />
        <RouletteRules />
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
