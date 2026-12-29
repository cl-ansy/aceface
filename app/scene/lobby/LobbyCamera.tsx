import { useCallback, useLayoutEffect, useRef } from "react";
import { MathUtils } from "three";
import type { PerspectiveCamera } from "three";
import { invalidate, useFrame, useThree } from "@react-three/fiber";
import { useAtomValue, useSetAtom } from "jotai";

import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import type { Placement } from "@/lib/table";
import TableCamera from "@/scene/common/cameras/TableCamera";
import {
  changeAxes,
  GLIDE_MS,
  moveOnGlide,
  standAt,
} from "@/scene/lobby/glide";
import type { Glide } from "@/scene/lobby/glide";
import { nearness } from "@/scene/lobby/shading";
import { LOBBY_ORIGIN } from "@/scene/lobby/Placed";
import { arrivalPose, startPose } from "@/scene/lobby/views";
import { isGlidingAtom, landingAtom, openPlaceAtom } from "@/state/lobbyScene";
import type { Landing } from "@/state/lobbyScene";
import { currentTableAtom } from "@/state/table";

import { gameAt } from "../../../apiContract.ts";

/** Past the farthest table from full zoom. The floor and the backdrop have no far end. */
const FAR = 400;

/** What the camera was last placed for. */
type Seen = {
  readonly table: string | null;
  readonly origin: Placement;
  readonly width: number;
  readonly height: number;
};

type Trip = Glide & {
  readonly table: string | null;
  /** The camera's zoom as it set off. */
  readonly zoom: number;
  readonly nearness: number;
  /** Null until its first frame, since what a table loads can hold that up. */
  startedAt: number | null;
};

const NO_ZOOM = 1;
/** A useFrame priority. Under 0 it goes first, and R3F still renders. */
const BEFORE_THE_REST = -1;
const IN_LOBBY = 0;
const AT_TABLE = 1;

function nearnessAt(table: string | null): number {
  return table === null ? IN_LOBBY : AT_TABLE;
}

/** A table's controls zoom the camera itself on a trackpad's pinch, and the next place has to start with none. */
function setZoom(camera: PerspectiveCamera, zoom: number): void {
  if (camera.zoom !== zoom) {
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
  }
}

/**
 * The one camera the lobby and its tables are seen through. It stands at the
 * Canvas's root, since a table's controls orbit in the world's axes, and
 * changes axes with the lobby as another place comes to the origin. It's moved
 * from here in the lobby and on the way, and by the table's controls once it
 * has landed at one.
 */
export function LobbyCamera() {
  const ref = useRef<PerspectiveCamera>(null);
  const seen = useRef<Seen | null>(null);
  const trip = useRef<Trip | null>(null);
  const width = useThree(({ size }) => size.width);
  const height = useThree(({ size }) => size.height);
  const table = useAtomValue(currentTableAtom);
  const place = useAtomValue(openPlaceAtom);
  const setLanding = useSetAtom(landingAtom);
  const setIsGliding = useSetAtom(isGlidingAtom);
  const isElsewhere = table !== null && place === null;

  const land = useCallback(
    (landing: Landing | null) => {
      setIsGliding(false);
      setLanding(landing);
    },
    [setIsGliding, setLanding],
  );

  // Before the one below, which places the camera anew when this is mounted again.
  useLayoutEffect(
    () => () => {
      seen.current = null;
      land(null);
    },
    [land],
  );

  useLayoutEffect(() => {
    const camera = ref.current;
    if (camera === null) {
      return;
    }
    const before = seen.current;
    if (isElsewhere) {
      seen.current = null;
      trip.current = null;
      land(null);
      return;
    }
    const origin = place ?? LOBBY_ORIGIN;
    seen.current = { table, origin, width, height };
    const isSameStop = before !== null && before.table === table;
    if (isSameStop && table !== null && trip.current === null) {
      // The table's controls have it.
      return;
    }
    if (before !== null) {
      changeAxes(camera, before.origin, origin);
    }
    const screen = { width, height };
    const to = standAt(
      table === null ? arrivalPose(screen) : startPose(gameAt(table), screen),
    );
    if (
      before === null ||
      isSameStop ||
      window.matchMedia(REDUCED_MOTION_QUERY).matches
    ) {
      trip.current = null;
      camera.position.copy(to.position);
      camera.quaternion.copy(to.turn);
      setZoom(camera, NO_ZOOM);
      nearness.value = nearnessAt(table);
      land({ table, hasGlided: false });
    } else {
      trip.current = {
        table,
        from: {
          position: camera.position.clone(),
          turn: camera.quaternion.clone(),
        },
        to,
        isOut: table === null,
        zoom: camera.zoom,
        nearness: nearness.value,
        startedAt: null,
      };
      setIsGliding(true);
      setLanding(null);
    }
    invalidate();
  }, [
    isElsewhere,
    table,
    place,
    width,
    height,
    land,
    setIsGliding,
    setLanding,
  ]);

  useFrame(() => {
    const current = trip.current;
    if (current === null || ref.current === null) {
      return;
    }
    const now = performance.now();
    current.startedAt ??= now;
    const share = Math.min((now - current.startedAt) / GLIDE_MS, 1);
    moveOnGlide(ref.current, current, share);
    setZoom(ref.current, MathUtils.lerp(current.zoom, NO_ZOOM, share));
    nearness.value = MathUtils.lerp(
      current.nearness,
      nearnessAt(current.table),
      MathUtils.smoothstep(share, 0, 1),
    );
    if (share < 1) {
      invalidate();
      return;
    }
    trip.current = null;
    land({ table: current.table, hasGlided: true });
    // Before the tables, which are drawn at the light it sets.
  }, BEFORE_THE_REST);

  return <TableCamera ref={ref} far={FAR} makeDefault={!isElsewhere} />;
}
