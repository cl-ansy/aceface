import { Vector3 } from "three";
import type { Camera } from "three";

import { TABLE } from "@/lib/table";
import { DEALER_BADGE_ANCHOR } from "@/scene/blackjack/layout";
import type { Anchor } from "@/scene/blackjack/layout";
import {
  cameraPosition,
  railAzimuth,
  START_DISTANCE,
  START_POLAR,
} from "@/scene/common/cameras/orbit";

/** Where a badge's centre lands on the canvas, in CSS pixels, and how large it draws. */
export type BadgePlacement = {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
};

/**
 * How far the dealer's badge is from the farthest seat's start view, at the
 * farther start distance. Every badge as near as the dealer's, your own
 * included, draws at full size, so the totals you play by stay readable.
 * Pulling back further shrinks badges so they don't pile up, and coming
 * closer doesn't grow them past full size.
 */
export const FULL_SIZE_DISTANCE = Math.max(
  ...TABLE.bettingBoxes.map((box) =>
    cameraPosition(
      Math.max(START_DISTANCE.narrow, START_DISTANCE.wide),
      START_POLAR,
      railAzimuth(box),
    ).distanceTo(
      new Vector3(
        DEALER_BADGE_ANCHOR.x,
        DEALER_BADGE_ANCHOR.y,
        DEALER_BADGE_ANCHOR.z,
      ),
    ),
  ),
);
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
