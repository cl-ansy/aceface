import { Vector3 } from "three";
import type { Camera } from "three";

import { TABLE_HEIGHT } from "@/lib/constants";
import { BETTING_BOXES } from "@/lib/table";
import type { Anchor } from "@/scene/blackjack/layout";
import { DEFAULT_AZIMUTH, orbitPose } from "@/scene/common/cameras/orbit";

/** Where a badge's centre lands on the canvas, in CSS pixels, and how large it draws. */
export type BadgePlacement = {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
};

const CENTRE_BOX_INDEX = Math.floor(BETTING_BOXES.length / 2);

/**
 * How far a seat's start view is from its own box, where a badge draws at
 * full size. Pulling back shrinks it so badges don't pile up, and coming
 * closer doesn't grow it past full size.
 */
export const FULL_SIZE_DISTANCE = startViewToOwnBox();

function startViewToOwnBox(): number {
  const box = BETTING_BOXES[CENTRE_BOX_INDEX];
  if (box === undefined) {
    throw new Error("No centre box");
  }
  return orbitPose(DEFAULT_AZIMUTH).position.distanceTo(
    new Vector3(box.x, TABLE_HEIGHT, box.z),
  );
}
const MAX_SCALE = 1;
// project() puts a point behind the camera past the far plane.
const FAR_PLANE_NDC = 1;

/** The badge for `anchor` as `camera` sees it, or null when it's behind the camera. */
export function badgePlacement(
  anchor: Anchor,
  camera: Camera,
  size: { readonly width: number; readonly height: number },
): BadgePlacement | null {
  const world = new Vector3(anchor.x, anchor.y, anchor.z);
  const distance = world.distanceTo(camera.getWorldPosition(new Vector3()));
  const ndc = world.clone().project(camera);
  if (ndc.z > FAR_PLANE_NDC) {
    return null;
  }
  return {
    x: ((ndc.x + 1) / 2) * size.width,
    y: ((1 - ndc.y) / 2) * size.height,
    scale: Math.min(MAX_SCALE, FULL_SIZE_DISTANCE / distance),
  };
}
