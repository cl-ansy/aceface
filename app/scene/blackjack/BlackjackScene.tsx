import { Suspense } from "react";
import { useAtomValue } from "jotai";

import { orLoadFailed } from "@/components/LoadFailed";
import { statsAtom } from "@/scene/dev/statsAtom";
import StatsFailed from "@/scene/dev/StatsFailed";
import Stools from "@/scene/common/meshes/Stools";
import TableMesh from "@/scene/common/meshes/TableMesh";
import BlackjackGameManager from "@/scene/blackjack/BlackjackGameManager";
import Peeker from "@/scene/blackjack/Peeker";
import RackFloat from "@/scene/blackjack/RackFloat";

const Stats = orLoadFailed(() => import("@/scene/dev/Stats"), StatsFailed);

export default function BlackjackScene() {
  const statsOn = useAtomValue(statsAtom);
  return (
    <>
      <TableMesh />
      <Stools />
      <RackFloat />
      <Peeker />
      <BlackjackGameManager />
      {/* Its own boundary, so loading the chunk mid-round doesn't put the table's loading bar back. */}
      {statsOn ? (
        <Suspense fallback={null}>
          <Stats />
        </Suspense>
      ) : null}
    </>
  );
}
