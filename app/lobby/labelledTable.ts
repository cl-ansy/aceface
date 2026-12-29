import { Vector3 } from "three";
import type { Camera } from "three";

import type { Placement } from "@/lib/table";
import type { Box, LabelledTable } from "@/lobby/labelPlaces";

/** The camera, and the size of the screen it fills. */
export type Seen = {
  readonly camera: Camera;
  readonly size: { readonly width: number; readonly height: number };
};

/** Clear of the felt, the wheel and the stools. */
const OVER_TABLE_Y = 14;
/** Just over the felt. */
const BESIDE_TABLE_Y = 10;
/** Roulette's, rail included, the larger of the two. */
const TABLE_TOP = { halfWidth: 12.2, halfDepth: 6.3, y: 9 };

function onScreen(
  { x, z }: Pick<Placement, "x" | "z">,
  y: number,
  { camera, size }: Seen,
): { readonly x: number; readonly y: number } {
  const point = new Vector3(x, y, z).project(camera);
  return {
    x: ((point.x + 1) / 2) * size.width,
    y: ((1 - point.y) / 2) * size.height,
  };
}

function topOnScreen({ x, z }: Placement, seen: Seen): Box {
  const { halfWidth, halfDepth, y } = TABLE_TOP;
  const corners = [-halfWidth, halfWidth].flatMap((right) =>
    [-halfDepth, halfDepth].map((front) =>
      onScreen({ x: x + right, z: z + front }, y, seen),
    ),
  );
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

/** A table as the camera sees it, with the size of its label. */
export function labelledTable(
  name: string,
  place: Placement,
  label: Pick<LabelledTable, "width" | "height">,
  seen: Seen,
): LabelledTable {
  return {
    name,
    distance: seen.camera.position.distanceTo(
      new Vector3(place.x, BESIDE_TABLE_Y, place.z),
    ),
    over: onScreen(place, OVER_TABLE_Y, seen),
    besideY: onScreen(place, BESIDE_TABLE_Y, seen).y,
    top: topOnScreen(place, seen),
    width: label.width,
    height: label.height,
  };
}
