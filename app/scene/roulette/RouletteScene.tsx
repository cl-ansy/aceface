import { Suspense } from "react";
import { useAtomValue } from "jotai";

import { orLoadFailed } from "@/components/LoadFailed";
import { Announcement } from "@/scene/common/hud/Announcement";
import TableScene from "@/scene/common/scenes/TableScene";
import { statsAtom } from "@/scene/dev/statsAtom";
import StatsFailed from "@/scene/dev/StatsFailed";
import RouletteControls from "@/scene/roulette/camera/RouletteControls";
import { LayoutButtons } from "@/scene/roulette/hud/LayoutButtons";
import { RouletteBar } from "@/scene/roulette/hud/RouletteBar";
import ViewSwitch from "@/scene/roulette/hud/ViewSwitch";
import Chips from "@/scene/roulette/pieces/Chips";
import ChipShadows from "@/scene/roulette/pieces/ChipShadows";
import RouletteMesh from "@/scene/roulette/pieces/RouletteMesh";
import RoulettePlayer from "@/scene/roulette/pieces/RoulettePlayer";
import SpotAmounts from "@/scene/roulette/pieces/SpotAmounts";
import { ui } from "@/scene/ui";

const Stats = orLoadFailed(() => import("@/scene/dev/Stats"), StatsFailed);

export default function RouletteScene() {
  const statsOn = useAtomValue(statsAtom);
  return (
    <TableScene controls={<RouletteControls />}>
      <RouletteMesh />
      <ChipShadows />
      <Chips />
      <SpotAmounts />
      <ViewSwitch />
      <RoulettePlayer />
      <ui.In>
        <Announcement />
        <LayoutButtons />
        <RouletteBar />
      </ui.In>
      {/* Its own boundary, so loading the chunk mid-spin doesn't put the table's loading bar back. */}
      {statsOn ? (
        <Suspense fallback={null}>
          <Stats />
        </Suspense>
      ) : null}
    </TableScene>
  );
}
