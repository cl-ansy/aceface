import { lazy } from "react";

import { hasParam, STATS_PARAM } from "@/dev/devParams";
import Stools from "@/scene/common/meshes/Stools";
import TableMesh from "@/scene/common/meshes/TableMesh";
import BlackjackGameManager from "@/scene/blackjack/BlackjackGameManager";
import RackFloat from "@/scene/blackjack/RackFloat";

const Stats = hasParam(window.location.search, STATS_PARAM)
  ? lazy(() => import("@/scene/dev/Stats"))
  : null;

export default function BlackjackScene() {
  return (
    <>
      <TableMesh />
      <Stools />
      <RackFloat />
      <BlackjackGameManager />
      {Stats ? <Stats /> : null}
    </>
  );
}
