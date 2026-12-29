import { useLayoutEffect, useMemo } from "react";
import { useSetAtom } from "jotai";

import { FIRST_PLACE } from "@/lib/lobby";
import { nearness } from "@/scene/common/lighting/lampLevel";
import { pageAssetsAtom } from "@/scene/common/loaders/loadingProgress";
import { Room } from "@/scene/common/room/Room";
import { ROOM_MODEL_PATH } from "@/scene/common/room/roomModel";
import { PlacedAtOrigin } from "@/scene/lobby/Placed";

import type { GameName } from "../../../../apiContract.ts";

const AT_A_SEAT = 1;

/** The room round a table with no place in the lobby: the same floor with one bay, and one lamp. */
export function RoomAlone({ game }: { readonly game: GameName }) {
  const setPageAssets = useSetAtom(pageAssetsAtom);
  const tables = useMemo(() => [{ game, place: FIRST_PLACE }], [game]);
  useLayoutEffect(() => {
    nearness.value = AT_A_SEAT;
    setPageAssets((paths) =>
      paths.includes(ROOM_MODEL_PATH) ? paths : [...paths, ROOM_MODEL_PATH],
    );
  }, [setPageAssets]);
  return (
    <PlacedAtOrigin place={FIRST_PLACE}>
      <Room tables={tables} />
    </PlacedAtOrigin>
  );
}
