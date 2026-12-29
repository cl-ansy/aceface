import { Suspense, useState } from "react";
import { useAtomValue } from "jotai";

import LoadingProgress from "@/scene/common/loaders/LoadingProgress";
import TableCamera from "@/scene/common/cameras/TableCamera";
import TableLighting from "@/scene/common/lighting/TableLighting";
import Floor from "@/scene/common/meshes/Floor";
import AssetErrorBoundary from "@/scene/common/scenes/AssetErrorBoundary";
import { WarmedUp } from "@/scene/lobby/WarmedUp";
import { isLandedAtom, openPlaceAtom } from "@/state/lobbyScene";
import { currentTableAtom } from "@/state/table";

type Props = {
  readonly controls: React.ReactNode;
  readonly children: React.ReactNode;
};

/** A table on a floor of its own. */
function TableAlone({ controls, children }: Props) {
  return (
    <>
      <TableCamera />
      {controls}
      <TableLighting />
      <Floor />

      <AssetErrorBoundary>
        <Suspense fallback={<LoadingProgress />}>{children}</Suspense>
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
    <TableAlone controls={controls}>{children}</TableAlone>
  );
}
