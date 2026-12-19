import TopBar from "@/components/TopBar";
import Canvas from "@/scene/Canvas";
import TableScene from "@/scene/common/scenes/TableScene";
import BlackjackScene from "@/scene/blackjack/BlackjackScene";
import RulesPlacard from "@/scene/blackjack/RulesPlacard";
import { ui } from "@/scene/ui";

/**
 * The HUD lies over the canvas and lets pointer events through, so a camera
 * drag can start anywhere but on a bar. Its padding clears a phone's notch
 * and toolbars.
 */
export default function Blackjack() {
  return (
    <>
      <div
        className="pointer-events-none fixed inset-0 z-10 flex flex-col gap-3
          pt-[max(0.75rem,env(safe-area-inset-top))]
          pr-[max(0.75rem,env(safe-area-inset-right))]
          pb-[max(0.75rem,env(safe-area-inset-bottom))]
          pl-[max(0.75rem,env(safe-area-inset-left))]"
      >
        <TopBar />
        <div className="relative flex-1">
          <RulesPlacard />
          <ui.Out />
        </div>
      </div>
      <Canvas>
        <TableScene>
          <BlackjackScene />
        </TableScene>
      </Canvas>
    </>
  );
}
