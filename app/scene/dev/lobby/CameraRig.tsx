import { useLayoutEffect, useMemo, useRef } from "react";
import { MathUtils } from "three";
import type { Camera } from "three";
import { invalidate, useFrame, useThree } from "@react-three/fiber";
import { useAtomValue, useSetAtom } from "jotai";

import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import {
  atTableAtom,
  hasLandedAtom,
  tablesAtom,
  tableViewAtom,
} from "@/scene/dev/lobby/lobbyAtoms";
import { placedPose } from "@/scene/dev/lobby/lobbyViews";
import { GLIDE_MS, moveOnGlide, standAt } from "@/scene/lobby/glide";
import type { Glide } from "@/scene/lobby/glide";
import { nearness } from "@/scene/common/lighting/lampLevel";
import { arrivalPose } from "@/scene/lobby/views";

type Trip = Glide & {
  readonly startedAt: number;
  readonly nearness: number;
};

type Placed = { readonly camera: Camera; readonly view: unknown };

/** Stands the camera in the lobby or at a table, and glides between them. The camera is in the lobby's axes, so it stays put as the lobby moves. */
export function CameraRig() {
  const camera = useThree((state) => state.camera);
  const width = useThree(({ size }) => size.width);
  const height = useThree(({ size }) => size.height);
  const at = useAtomValue(atTableAtom);
  const view = useAtomValue(tableViewAtom);
  const tables = useAtomValue(tablesAtom);
  const setHasLanded = useSetAtom(hasLandedAtom);
  const trip = useRef<Trip | null>(null);
  const placed = useRef<Placed | null>(null);
  const place = at?.place;
  const stand = useMemo(() => {
    const screen = { width, height };
    return standAt(
      place === undefined || view === null
        ? arrivalPose(
            screen,
            tables.map((table) => table.place),
          )
        : placedPose(view.pose(screen), place),
    );
  }, [place, view, tables, width, height]);

  // Only a new view glides: a new camera or size lands at once.
  useLayoutEffect(() => {
    const isGliding =
      placed.current?.camera === camera &&
      placed.current.view !== view &&
      !window.matchMedia(REDUCED_MOTION_QUERY).matches;
    placed.current = { camera, view };
    trip.current = {
      from: {
        position: camera.position.clone(),
        turn: camera.quaternion.clone(),
      },
      to: stand,
      isOut: view === null,
      startedAt: isGliding ? performance.now() : -GLIDE_MS,
      nearness: nearness.value,
    };
    invalidate();
  }, [camera, stand, view]);

  useFrame(() => {
    if (trip.current === null) {
      return;
    }
    const share = Math.min(
      (performance.now() - trip.current.startedAt) / GLIDE_MS,
      1,
    );
    moveOnGlide(camera, trip.current, share);
    nearness.value = MathUtils.lerp(
      trip.current.nearness,
      place === undefined ? 0 : 1,
      MathUtils.smoothstep(share, 0, 1),
    );
    if (share < 1) {
      invalidate();
      return;
    }
    trip.current = null;
    if (place !== undefined) {
      setHasLanded(true);
    }
    // Before the tables, which are drawn at the light it sets.
  }, -1);

  return null;
}
