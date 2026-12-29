import type { ReactNode } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { useAtomValue, useSetAtom } from "jotai";

import { tableAction } from "@/lobby/lobbyText";
import { lobbyStoppedAtom, seatTableAtom } from "@/state/lobby";
import { hoveredTableAtom } from "@/state/lobbyScene";
import { switchTableAtom } from "@/state/switching";
import { currentTableAtom } from "@/state/table";

import type { LobbyTableView } from "../../../apiContract.ts";

/** How far a press can slide and still be a tap. */
const TAP_SLOP_PX = 8;

/** A table a tap goes to, as its key does. At a table nothing listens, or each move of the pointer would be cast at every one. */
export function PickableTable({
  table,
  children,
}: {
  readonly table: LobbyTableView | null;
  readonly children: ReactNode;
}) {
  const isYours = useAtomValue(seatTableAtom) === table?.name;
  const isInLobby = useAtomValue(currentTableAtom) === null;
  const isStopped = useAtomValue(lobbyStoppedAtom) !== null;
  const setHovered = useSetAtom(hoveredTableAtom);
  const switchTable = useSetAtom(switchTableAtom);
  if (
    table === null ||
    !isInLobby ||
    isStopped ||
    tableAction(table, isYours) === null
  ) {
    return <group>{children}</group>;
  }
  return (
    <group
      onClick={(event: ThreeEvent<MouseEvent>) => {
        event.stopPropagation();
        if (event.delta <= TAP_SLOP_PX) {
          switchTable(table.name);
        }
      }}
      onPointerOver={(event: ThreeEvent<PointerEvent>) => {
        // Not the ones behind it too.
        event.stopPropagation();
        setHovered(table.name);
      }}
      onPointerOut={() => setHovered(null)}
    >
      {children}
    </group>
  );
}
