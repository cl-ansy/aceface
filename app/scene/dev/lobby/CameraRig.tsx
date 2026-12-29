import { useLayoutEffect, useMemo, useRef } from "react";
import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import type { Camera } from "three";
import { invalidate, useFrame, useThree } from "@react-three/fiber";
import { useAtomValue, useSetAtom } from "jotai";

import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import type { OrbitPose } from "@/scene/common/cameras/orbit";
import {
  atTableAtom,
  hasLandedAtom,
  tableViewAtom,
} from "@/scene/dev/lobby/lobbyAtoms";
import { placedPose } from "@/scene/dev/lobby/lobbyViews";
import { nearness } from "@/scene/lobby/shading";
import { arrivalPose } from "@/scene/lobby/views";

const GLIDE_MS = 1200;
const WORLD_UP = new Vector3(0, 1, 0);

type Stand = { readonly position: Vector3; readonly turn: Quaternion };

type Glide = {
  readonly from: Stand;
  readonly to: Stand;
  readonly startedAt: number;
  readonly nearness: number;
};

type Placed = { readonly camera: Camera; readonly view: unknown };

function standAt({ position, target }: OrbitPose): Stand {
  return {
    position,
    turn: new Quaternion().setFromRotationMatrix(
      new Matrix4().lookAt(position, target, WORLD_UP),
    ),
  };
}

/** Stands the camera in the lobby or at a table, and glides between them. The camera is in the lobby's axes, so it stays put as the lobby moves. */
export function CameraRig() {
  const camera = useThree((state) => state.camera);
  const width = useThree(({ size }) => size.width);
  const height = useThree(({ size }) => size.height);
  const at = useAtomValue(atTableAtom);
  const view = useAtomValue(tableViewAtom);
  const setHasLanded = useSetAtom(hasLandedAtom);
  const glide = useRef<Glide | null>(null);
  const placed = useRef<Placed | null>(null);
  const place = at?.place;
  const stand = useMemo(() => {
    const screen = { width, height };
    return standAt(
      place === undefined || view === null
        ? arrivalPose(screen)
        : placedPose(view.pose(screen), place),
    );
  }, [place, view, width, height]);

  // Only a new view glides: a new camera or size lands at once.
  useLayoutEffect(() => {
    const isGliding =
      placed.current?.camera === camera &&
      placed.current.view !== view &&
      !window.matchMedia(REDUCED_MOTION_QUERY).matches;
    placed.current = { camera, view };
    glide.current = {
      from: {
        position: camera.position.clone(),
        turn: camera.quaternion.clone(),
      },
      to: stand,
      startedAt: isGliding ? performance.now() : -GLIDE_MS,
      nearness: nearness.value,
    };
    invalidate();
  }, [camera, stand, view]);

  useFrame(() => {
    if (glide.current === null) {
      return;
    }
    const { from, to, startedAt, nearness: before } = glide.current;
    const share = MathUtils.smoothstep(
      (performance.now() - startedAt) / GLIDE_MS,
      0,
      1,
    );
    camera.position.lerpVectors(from.position, to.position, share);
    camera.quaternion.slerpQuaternions(from.turn, to.turn, share);
    nearness.value = MathUtils.lerp(before, place === undefined ? 0 : 1, share);
    if (share < 1) {
      invalidate();
      return;
    }
    glide.current = null;
    if (place !== undefined) {
      setHasLanded(true);
    }
    // Before the tables, which are drawn at the light it sets.
  }, -1);

  return null;
}
