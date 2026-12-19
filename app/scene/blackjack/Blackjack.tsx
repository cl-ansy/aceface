import { useAtomValue } from "jotai";

import type { SeatNumber } from "@game/blackjack/rules";

import { CUP_HOLDERS } from "@/lib/table";
import Canvas from "@/scene/Canvas";
import { DEFAULT_AZIMUTH, seatAzimuth } from "@/scene/common/cameras/orbit";
import TableScene from "@/scene/common/scenes/TableScene";
import BlackjackScene from "@/scene/blackjack/BlackjackScene";
import RulesPlacard from "@/scene/blackjack/RulesPlacard";
import TableCorner from "@/scene/blackjack/TableCorner";
import { ui } from "@/scene/ui";
import { yourSeatAtom } from "@/state/blackjackAtoms";

function homeAzimuth(seat: SeatNumber | null): number {
  const cupHolder = seat === null ? undefined : CUP_HOLDERS[seat - 1];
  return cupHolder === undefined ? DEFAULT_AZIMUTH : seatAzimuth(cupHolder);
}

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
        <div className="relative flex-1">
          {/* A column on a phone, which hasn't the width for both side by side. */}
          <div
            className="absolute inset-x-0 top-0 flex flex-col items-end gap-2
              sm:flex-row-reverse sm:items-start sm:justify-between"
          >
            <TableCorner />
            <RulesPlacard />
          </div>
          <ui.Out />
        </div>
      </div>
      <Canvas>
        <TableScene
          homeAzimuth={
            yourSeat === undefined ? undefined : homeAzimuth(yourSeat)
          }
        >
          <BlackjackScene />
        </TableScene>
      </Canvas>
    </>
  );
}
