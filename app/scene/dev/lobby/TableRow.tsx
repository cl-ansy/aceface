import { useLayoutEffect } from "react";
import { invalidate, useThree } from "@react-three/fiber";

import {
  EdgeLighting,
  LAMP_INTENSITY,
  TableLamp,
} from "@/scene/common/lighting/TableLighting";
import { FullModel } from "@/scene/dev/lobby/FullTable";
import { rowPose } from "@/scene/dev/lobby/lobbyViews";
import { LOW_KINDS } from "@/scene/lobby/lobbyModels";
import type { LowKind } from "@/scene/lobby/lobbyModels";
import { LowTable } from "@/scene/lobby/LowTable";
import { Placed } from "@/scene/lobby/Placed";

import type { GameName } from "../../../../apiContract.ts";

const SPACING: Readonly<Record<GameName, number>> = {
  blackjack: 35,
  roulette: 26,
};
const MIDDLE = 2;
/** From left to right, the full table in the middle. */
export const ROW: ReadonlyArray<LowKind | "full"> = [
  ...LOW_KINDS.slice(0, MIDDLE),
  "full",
  ...LOW_KINDS.slice(MIDDLE),
];

/** A game's low tables side by side with the full one, each under a lamp of its own. */
export function TableRow({ game }: { readonly game: GameName }) {
  const camera = useThree((state) => state.camera);
  const width = useThree(({ size }) => size.width);
  const height = useThree(({ size }) => size.height);

  useLayoutEffect(() => {
    const { position, target } = rowPose(ROW.length * SPACING[game], {
      width,
      height,
    });
    camera.position.copy(position);
    camera.lookAt(target);
    invalidate();
  }, [camera, game, width, height]);

  return (
    <>
      <EdgeLighting />
      {ROW.map((kind, index) => (
        <Placed
          key={kind}
          place={{ x: (index - MIDDLE) * SPACING[game], z: 0, rotationY: 0 }}
        >
          <TableLamp intensity={LAMP_INTENSITY} castShadow={kind === "full"} />
          {kind === "full" ? (
            <FullModel game={game} />
          ) : (
            <LowTable game={game} kind={kind} />
          )}
        </Placed>
      ))}
    </>
  );
}
