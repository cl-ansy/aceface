import { Component, Suspense, useMemo } from "react";
import type { ReactNode } from "react";
import { useLoader } from "@react-three/fiber";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import { FIRST_PLACE } from "@/lib/lobby";
import { reportFailure } from "@/scene/canvasFailure";
import { Room } from "@/scene/common/room/Room";
import { ROOM_MODEL_PATH } from "@/scene/common/room/roomModel";
import { PlacedAtOrigin } from "@/scene/lobby/Placed";

import type { GameName } from "../../../../apiContract.ts";

/** Leaves the table in the dark when the room can't load, since it plays the same without one. */
class RoomErrorBoundary extends Component<
  { readonly children: ReactNode },
  { readonly hasFailed: boolean }
> {
  override state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  override componentDidCatch(error: unknown) {
    // The failure is kept with the file, and would fail the next table's room too.
    useLoader.clear(GLTFLoader, ROOM_MODEL_PATH);
    void reportFailure("crashed", error, null);
  }

  override render() {
    return this.state.hasFailed ? null : this.props.children;
  }
}

/** The room round a table with no place in the lobby: the same floor with one bay, and one lamp. The table doesn't wait for it. */
export function RoomAlone({ game }: { readonly game: GameName }) {
  const tables = useMemo(() => [{ game, place: FIRST_PLACE }], [game]);
  return (
    <RoomErrorBoundary>
      <Suspense fallback={null}>
        <PlacedAtOrigin place={FIRST_PLACE}>
          <Room tables={tables} />
        </PlacedAtOrigin>
      </Suspense>
    </RoomErrorBoundary>
  );
}
