import { Suspense } from "react";
import { useAtomValue } from "jotai";

import { orLoadFailed } from "@/components/LoadFailed";
import TableControls from "@/scene/common/controls/TableControls";
import TableScene from "@/scene/common/scenes/TableScene";
import { statsAtom } from "@/scene/dev/statsAtom";
import StatsFailed from "@/scene/dev/StatsFailed";
import Stools from "@/scene/common/meshes/Stools";
import TableMesh from "@/scene/common/meshes/TableMesh";
import { seatHomeAzimuth } from "@/scene/blackjack/badges/anchors";
import BlackjackParts from "@/scene/blackjack/BlackjackParts";
import Peeker from "@/scene/blackjack/pieces/Peeker";
import RackFloat from "@/scene/blackjack/pieces/RackFloat";
import { yourSeatAtom } from "@/state/blackjackAtoms";

const Stats = orLoadFailed(() => import("@/scene/dev/Stats"), StatsFailed);

/** The camera starts from your seat. */
function SeatControls() {
  const yourSeat = useAtomValue(yourSeatAtom);
  return (
    <TableControls
      homeAzimuth={
        yourSeat === undefined ? undefined : seatHomeAzimuth(yourSeat)
      }
    />
  );
}

export default function BlackjackScene() {
  const statsOn = useAtomValue(statsAtom);
  return (
    <TableScene controls={<SeatControls />}>
      <TableMesh />
      <Stools />
      <RackFloat />
      <Peeker />
      <BlackjackParts />
      {/* Its own boundary, so loading the chunk mid-round doesn't put the table's loading bar back. */}
      {statsOn ? (
        <Suspense fallback={null}>
          <Stats />
        </Suspense>
      ) : null}
    </TableScene>
  );
}
