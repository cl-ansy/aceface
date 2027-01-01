import { Suspense, useEffect, useLayoutEffect, useState } from "react";
import { useAtomValue } from "jotai";

import { soundPlayer } from "@/audio/soundPlayer";
import LoadingProgress from "@/scene/common/loaders/LoadingProgress";
import TableCamera from "@/scene/common/cameras/TableCamera";
import { LampLighting } from "@/scene/common/lighting/LampLighting";
import { nearness } from "@/scene/common/lighting/lampLevel";
import { RoomAlone } from "@/scene/common/room/RoomAlone";
import AssetErrorBoundary from "@/scene/common/scenes/AssetErrorBoundary";
import { WarmedUp } from "@/scene/lobby/WarmedUp";
import { isLandedAtom, openPlaceAtom } from "@/state/lobbyScene";
import { currentTableAtom } from "@/state/table";

import { gameAt } from "../../../../apiContract.ts";

type Props = {
  readonly controls: React.ReactNode;
  readonly children: React.ReactNode;
};

const AT_A_SEAT = 1;

/** Put beside a table's models under their Suspense, it loads the sounds only once those are in. */
function SoundLoader(): null {
  useEffect(() => soundPlayer.load(), []);
  return null;
}

/** A table in a room of its own. */
function TableAlone({
  table,
  controls,
  children,
}: Props & { readonly table: string | null }) {
  useLayoutEffect(() => {
    nearness.value = AT_A_SEAT;
  }, []);
  return (
    <>
      <TableCamera />
      {controls}
      <LampLighting isLit />
      {table !== null && <RoomAlone game={gameAt(table)} />}

      <AssetErrorBoundary>
        <Suspense fallback={<LoadingProgress />}>
          {children}
          <SoundLoader />
        </Suspense>
      </AssetErrorBoundary>
    </>
  );
}

/** A table in the lobby, which brings the camera to it and has its lights and floor. */
function TableInLobby({
  table,
  controls,
  children,
}: Props & { table: string }) {
  const isLanded = useAtomValue(isLandedAtom);
  return (
    <>
      {isLanded && controls}
      <AssetErrorBoundary>
        <Suspense fallback={isLanded ? <LoadingProgress /> : null}>
          <WarmedUp table={table}>{children}</WarmedUp>
          <SoundLoader />
        </Suspense>
      </AssetErrorBoundary>
    </>
  );
}

/** Once its table is left it draws nothing, so the low table shows and the lobby moves in the same commit. */
export default function TableScene({ controls, children }: Props) {
  const openTable = useAtomValue(currentTableAtom);
  const [table] = useState(openTable);
  const isInLobby = useAtomValue(openPlaceAtom) !== null;
  if (table !== openTable) {
    return null;
  }
  return isInLobby && table !== null ? (
    <TableInLobby table={table} controls={controls}>
      {children}
    </TableInLobby>
  ) : (
    <TableAlone table={table} controls={controls}>
      {children}
    </TableAlone>
  );
}
