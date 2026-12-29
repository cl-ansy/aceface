import { Vector3 } from "three";
import type { Camera } from "three";

import { stoolPlacement, TABLE } from "@/lib/table";
import type { Placement } from "@/lib/table";
import type {
  Box,
  LabelledTable,
  Outline,
  ScreenPoint,
} from "@/lobby/labelPlaces";

import type { GameName } from "../../apiContract.ts";

/** The camera, and the size of the screen it fills. */
export type Seen = {
  readonly camera: Camera;
  readonly size: { readonly width: number; readonly height: number };
};

/** A block standing on the floor, in its table's axes. */
type Solid = {
  readonly x: number;
  readonly z: number;
  readonly halfWidth: number;
  readonly halfDepth: number;
  readonly height: number;
};

/** Clear of the felt, the wheel and the stools. */
const OVER_TABLE_Y = 14;
/** Just over the felt. */
const FELT_Y = 10;
/** Measured off the low tables' models, rail included. */
const TABLE_SOLIDS: Readonly<Record<GameName, Solid>> = {
  blackjack: { x: 0, z: 0, halfWidth: 10.9, halfDepth: 6.9, height: 9.6 },
  roulette: { x: 0, z: 0, halfWidth: 12.2, halfDepth: 6.4, height: 9.6 },
};
const STOOL = { halfWidth: 2.5, halfDepth: 2.1, height: 9 };
const STOOL_SOLIDS: ReadonlyArray<Solid> = TABLE.cupHolders.map((cupHolder) => {
  const { x, z } = stoolPlacement(cupHolder);
  return { x, z, ...STOOL };
});
const SOLIDS: Readonly<Record<GameName, ReadonlyArray<Solid>>> = {
  blackjack: [TABLE_SOLIDS.blackjack, ...STOOL_SOLIDS],
  roulette: [TABLE_SOLIDS.roulette],
};
const UP = new Vector3(0, 1, 0);

/** Where a point in a table's axes is on the screen. */
function onScreen(
  point: Vector3,
  { x, z, rotationY }: Placement,
  { camera, size }: Seen,
): ScreenPoint {
  const at = point
    .applyAxisAngle(UP, rotationY)
    .add(new Vector3(x, 0, z))
    .project(camera);
  return {
    x: ((at.x + 1) / 2) * size.width,
    y: ((1 - at.y) / 2) * size.height,
  };
}

function cornersAt(
  { x, z, halfWidth, halfDepth }: Solid,
  y: number,
  place: Placement,
  seen: Seen,
): Outline {
  return [-halfWidth, halfWidth].flatMap((right) =>
    [-halfDepth, halfDepth].map((front) =>
      onScreen(new Vector3(x + right, y, z + front), place, seen),
    ),
  );
}

function boxRound(outline: Outline): Box {
  const xs = outline.map(({ x }) => x);
  const ys = outline.map(({ y }) => y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

/** A table as the camera sees it, with the size of its label. */
export function labelledTable(
  {
    name,
    game,
    place,
  }: {
    readonly name: string;
    readonly game: GameName;
    readonly place: Placement;
  },
  label: Pick<LabelledTable, "width" | "height">,
  seen: Seen,
): LabelledTable {
  const solid = TABLE_SOLIDS[game];
  return {
    name,
    distance: seen.camera.position.distanceTo(
      new Vector3(place.x, FELT_Y, place.z),
    ),
    over: onScreen(new Vector3(0, OVER_TABLE_Y, 0), place, seen),
    feltY: onScreen(new Vector3(0, FELT_Y, 0), place, seen).y,
    middleY: onScreen(new Vector3(0, FELT_Y / 2, 0), place, seen).y,
    top: boxRound(cornersAt(solid, solid.height, place, seen)),
    outlines: SOLIDS[game].map((each) => [
      ...cornersAt(each, 0, place, seen),
      ...cornersAt(each, each.height, place, seen),
    ]),
    width: label.width,
    height: label.height,
  };
}
