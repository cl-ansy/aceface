import { Suspense } from "react";
import { useAtomValue } from "jotai";

import { orLoadFailed } from "@/components/LoadFailed";
import TableControls from "@/scene/common/controls/TableControls";
import TableScene from "@/scene/common/scenes/TableScene";
import { statsAtom } from "@/scene/dev/statsAtom";
import StatsFailed from "@/scene/dev/StatsFailed";
import Stools from "@/scene/common/meshes/Stools";
import TableMesh from "@/scene/common/meshes/TableMesh";
import BlackjackParts from "@/scene/blackjack/BlackjackParts";
import DiscardHolder from "@/scene/blackjack/pieces/DiscardHolder";
import Peeker from "@/scene/blackjack/pieces/Peeker";
import RackFloat from "@/scene/blackjack/pieces/RackFloat";
import { useSeatHome } from "@/scene/blackjack/useSeatHome";

const Stats = orLoadFailed(() => import("@/scene/dev/Stats"), StatsFailed);

/** The camera starts from your seat, or from one you could take. */
function SeatControls() {
  return <TableControls home={useSeatHome()} />;
}

export default function BlackjackScene() {
  const statsOn = useAtomValue(statsAtom);
  return (
    <TableScene controls={<SeatControls />}>
      <TableMesh />
      <Stools />
      <RackFloat />
      <Peeker />
      <DiscardHolder />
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
