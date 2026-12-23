import { lazy, Suspense } from "react";
import { useAtomValue } from "jotai";

import { loadStats } from "@/scene/dev/loadStats";
import { statsAtom } from "@/scene/dev/statsAtom";
import Stools from "@/scene/common/meshes/Stools";
import TableMesh from "@/scene/common/meshes/TableMesh";
import BlackjackGameManager from "@/scene/blackjack/BlackjackGameManager";
import PeekMirror from "@/scene/blackjack/PeekMirror";
import RackFloat from "@/scene/blackjack/RackFloat";

const Stats = lazy(loadStats);

export default function BlackjackScene() {
  const statsOn = useAtomValue(statsAtom);
  return (
    <>
      <TableMesh />
      <Stools />
      <RackFloat />
      <PeekMirror />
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
