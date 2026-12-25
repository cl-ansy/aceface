import { Box3, Vector3 } from "three";

import glbDataUrl from "/public/assets/models/Blackjack.glb?inline";
import { TABLE } from "@/lib/table";
import { cardBow } from "@/scene/blackjack/pieces/cardBow";
import { bowOffset } from "@/scene/blackjack/pieces/cardRests";
import type { Pose } from "@/scene/blackjack/pieces/pose";
import { poseMatrix } from "@/scene/blackjack/pieces/poseMatrix";
import { cardPoints } from "@/scene/blackjack/timeline/testing";
import type { DrawnCard } from "@/scene/blackjack/timeline/testing";
import {
  CARD_LENGTH,
  CARD_THICKNESS,
  CARD_WIDTH,
} from "@/scene/common/meshes/cards";
import { readModelParts } from "@/scene/common/meshes/gltf/testing";
import type { ModelPart } from "@/scene/common/meshes/gltf/testing";
import { PEEKER_MESH } from "@/scene/common/meshes/gltf/tableModel";

/** The housing's triangles are looked up by squares this wide. */
const CELL = 0.015;
const HALF_CARD_DIAGONAL = Math.hypot(CARD_WIDTH, CARD_LENGTH) / 2;
/** Past this far from the peeker's middle, no card reaches it. */
const REACH =
  HALF_CARD_DIAGONAL + Math.hypot(TABLE.peeker.width, TABLE.peeker.depth) / 2;

type Triangle = ModelPart["triangles"][number];

export type PeekerModel = {
  /**
   * How far a card is from the peeker, straight up or down, wherever one is
   * over the other: below zero where they pass through each other, Infinity
   * where neither is over the other.
   */
  readonly clearance: (card: DrawnCard) => number;
  /** Whether any of a card is over the window, at any height. */
  readonly coversWindow: (card: DrawnCard) => boolean;
};

function cellOf(coordinate: number): number {
  return Math.floor(coordinate / CELL);
}

/** Where the vertical line at (x, z) crosses a triangle, or null where it doesn't. */
function crossing([a, b, c]: Triangle, x: number, z: number): number | null {
  const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
  if (area === 0) {
    return null;
  }
  const ofB = ((x - a.x) * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / area;
  const ofC = ((b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z)) / area;
  return ofB < 0 || ofC < 0 || ofB + ofC > 1
    ? null
    : a.y + ofB * (b.y - a.y) + ofC * (c.y - a.y);
}

/** The peeker as the scene draws it, for holding cards to its real shape. For tests. */
export async function peekerModel(): Promise<PeekerModel> {
  const parts = (await readModelParts(glbDataUrl, PEEKER_MESH)).map((part) => ({
    ...part,
    points: part.points.map(onTable),
    triangles: part.triangles.map(([a, b, c]): Triangle => [
      onTable(a),
      onTable(b),
      onTable(c),
    ]),
  }));
  const [housing, window] = parts;
  if (housing === undefined || window === undefined) {
    throw new Error("The peeker isn't a housing and a window");
  }
  const cells = new Map<string, Array<Triangle>>();
  for (const triangle of housing.triangles) {
    const xs = triangle.map((point) => cellOf(point.x));
    const zs = triangle.map((point) => cellOf(point.z));
    for (let x = Math.min(...xs); x <= Math.max(...xs); x++) {
      for (let z = Math.min(...zs); z <= Math.max(...zs); z++) {
        const key = `${x},${z}`;
        cells.set(key, [...(cells.get(key) ?? []), triangle]);
      }
    }
  }
  const points = parts.flatMap((part) => part.points);
  const windowBounds = new Box3().setFromPoints([...window.points]);

  /** The housing is open under the felt, so a point is in it below an odd number of its faces. */
  function pointClearance({ x, y, z }: Vector3): number {
    const heights = (cells.get(`${cellOf(x)},${cellOf(z)}`) ?? []).flatMap(
      (triangle) => crossing(triangle, x, z) ?? [],
    );
    const isInside = heights.filter((height) => height > y).length % 2 === 1;
    const nearest = Math.min(...heights.map((height) => Math.abs(height - y)));
    return isInside ? -nearest : nearest;
  }

  function overCard({ pose, jitter }: DrawnCard): number {
    const intoCard = poseMatrix(pose, jitter).invert();
    const bow = cardBow(pose);
    const local = new Vector3();
    return points.reduce((lowest, point) => {
      const { x, y, z } = local.copy(point).applyMatrix4(intoCard);
      return Math.abs(x) <= CARD_WIDTH / 2 && Math.abs(z) <= CARD_LENGTH / 2
        ? Math.min(
            lowest,
            Math.abs(y - bow * bowOffset("H2", x)) - CARD_THICKNESS / 2,
          )
        : lowest;
    }, Infinity);
  }

  return {
    clearance: (card) =>
      isNearPeeker(card.pose)
        ? cardPoints(card).reduce(
            (lowest, point) => Math.min(lowest, pointClearance(point)),
            overCard(card),
          )
        : Infinity,
    coversWindow: (card) =>
      cardPoints(card).some(
        ({ x, z }) =>
          x >= windowBounds.min.x &&
          x <= windowBounds.max.x &&
          z >= windowBounds.min.z &&
          z <= windowBounds.max.z,
      ),
  };
}

function onTable(point: Vector3): Vector3 {
  const { x, y, z } = point;
  return point
    .clone()
    .set(TABLE.peeker.x + x, TABLE.feltY + y, TABLE.peeker.z + z);
}

function isNearPeeker({ x, z }: Pose): boolean {
  return Math.hypot(x - TABLE.peeker.x, z - TABLE.peeker.z) < REACH;
}
