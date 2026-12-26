import { SPOTS } from "@aceface/engine/roulette";
import type { Pocket, Spot } from "@aceface/engine/roulette";

import { ROULETTE_TABLE } from "@/lib/rouletteTable";

/** A place on the felt, seen from above: x from the zeros to the 2:1 boxes, z from the dealer to the players. */
export type LayoutPoint = { readonly x: number; readonly z: number };

/** A printed box of the layout, or what several share. */
export type LayoutBox = {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
};

const { streetXs, columnZs, zeros, columnBetsMaxX, dozens, evenMoney } =
  ROULETTE_TABLE.layout;

const COLUMN_COUNT = 3;
/** The even-money boxes from the zeros' end, two rows of numbers each two lines wide. */
const EVEN_MONEY_ORDER = ["low", "even", "red", "black", "odd", "high"];
const STREETS_PER_EVEN_MONEY_BOX = 2;
/** Where the zeros' boxes come to a point, past their straight part. */
export const ZEROS_TIP_X = -0.5;

function lineAt(lines: ReadonlyArray<number>, index: number): number {
  const line = lines[index];
  if (line === undefined) {
    throw new RangeError(`The layout has no line ${index}`);
  }
  return line;
}

const DEALERS_EDGE_Z = lineAt(columnZs, 0);
const PLAYERS_EDGE_Z = lineAt(columnZs, COLUMN_COUNT);
const NUMBERS_MIN_X = lineAt(streetXs, 0);
const NUMBERS_MAX_X = lineAt(streetXs, streetXs.length - 1);
/** Halfway across the gap between the numbers and the dozens, so a street's bet can be tapped on both sides of its line. */
const INSIDE_MAX_Z = (PLAYERS_EDGE_Z + dozens.minZ) / 2;

/** The printed box of one pocket. */
export function pocketBox(pocket: Pocket): LayoutBox {
  if (pocket === "0" || pocket === "00") {
    const { minX, splitZ } = zeros;
    return {
      minX,
      maxX: NUMBERS_MIN_X,
      minZ: pocket === "0" ? splitZ : DEALERS_EDGE_Z,
      maxZ: pocket === "0" ? PLAYERS_EDGE_Z : splitZ,
    };
  }
  const index = Number(pocket) - 1;
  const row = Math.floor(index / COLUMN_COUNT);
  // The 1s are on the players' side, and the lines start from the dealer's.
  const fromDealer = COLUMN_COUNT - 1 - (index % COLUMN_COUNT);
  return {
    minX: lineAt(streetXs, row),
    maxX: lineAt(streetXs, row + 1),
    minZ: lineAt(columnZs, fromDealer),
    maxZ: lineAt(columnZs, fromDealer + 1),
  };
}

/** Where all these boxes meet. A side they don't meet on comes out backwards, its min over its max. */
function meeting(boxes: ReadonlyArray<LayoutBox>): LayoutBox {
  return {
    minX: Math.max(...boxes.map(({ minX }) => minX)),
    maxX: Math.min(...boxes.map(({ maxX }) => maxX)),
    minZ: Math.max(...boxes.map(({ minZ }) => minZ)),
    maxZ: Math.min(...boxes.map(({ maxZ }) => maxZ)),
  };
}

/** The box round all of these. */
function around(boxes: ReadonlyArray<LayoutBox>): LayoutBox {
  return {
    minX: Math.min(...boxes.map(({ minX }) => minX)),
    maxX: Math.max(...boxes.map(({ maxX }) => maxX)),
    minZ: Math.min(...boxes.map(({ minZ }) => minZ)),
    maxZ: Math.max(...boxes.map(({ maxZ }) => maxZ)),
  };
}

/** The printed box of a dozen, a column or an even-money bet, or null for a bet on the numbers themselves. */
export function outsideBox({ id, kind, pockets }: Spot): LayoutBox | null {
  const { minX, maxX, minZ, maxZ } = around(pockets.map(pocketBox));
  switch (kind) {
    case "dozen":
      return { minX, maxX, ...dozens };
    case "column":
      return { minX: NUMBERS_MAX_X, maxX: columnBetsMaxX, minZ, maxZ };
    case "evenMoney": {
      const first = EVEN_MONEY_ORDER.indexOf(id) * STREETS_PER_EVEN_MONEY_BOX;
      return {
        minX: lineAt(streetXs, first),
        maxX: lineAt(streetXs, first + STREETS_PER_EVEN_MONEY_BOX),
        ...evenMoney,
      };
    }
    case "straight":
    case "split":
    case "street":
    case "corner":
    case "sixLine":
      return null;
  }
}

function middle({ minX, maxX, minZ, maxZ }: LayoutBox): LayoutPoint {
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
}

function insidePoint({ pockets }: Spot): LayoutPoint {
  const shared = meeting(pockets.map(pocketBox));
  const { x, z } = middle(shared);
  // Three numbers in a row never meet, so a street and a six line stand on
  // the players' edge.
  return { x, z: shared.minZ > shared.maxZ ? PLAYERS_EDGE_Z : z };
}

const OUTSIDE_BOXES = SPOTS.flatMap((spot) => {
  const box = outsideBox(spot);
  return box === null ? [] : [{ spot, box }];
});

const INSIDE_POINTS = SPOTS.filter((spot) => outsideBox(spot) === null).map(
  (spot) => ({ spot, point: insidePoint(spot) }),
);

const POINTS: ReadonlyMap<string, LayoutPoint> = new Map([
  ...OUTSIDE_BOXES.map(({ spot, box }) => [spot.id, middle(box)] as const),
  ...INSIDE_POINTS.map(({ spot, point }) => [spot.id, point] as const),
]);

/** Where a spot's chips stand. */
export function spotPoint(spotId: string): LayoutPoint {
  const point = POINTS.get(spotId);
  if (point === undefined) {
    throw new Error(`No spot ${spotId}`);
  }
  return point;
}

function distance(a: LayoutPoint, b: LayoutPoint): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function isOn({ x, z }: LayoutPoint, box: LayoutBox): boolean {
  return x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ;
}

const INSIDE_AREA: LayoutBox = {
  minX: ZEROS_TIP_X,
  maxX: NUMBERS_MAX_X,
  minZ: DEALERS_EDGE_Z,
  maxZ: INSIDE_MAX_Z,
};

/** The spot a tap here is for: the nearest one on the numbers, the box it's in outside them, or null off the print. */
export function spotAt({ x, z }: LayoutPoint): Spot | null {
  if (isOn({ x, z }, INSIDE_AREA)) {
    return INSIDE_POINTS.reduce((nearest, each) =>
      distance(each.point, { x, z }) < distance(nearest.point, { x, z })
        ? each
        : nearest,
    ).spot;
  }
  // The rest of the gap before the dozens is theirs.
  const isInGap = z > INSIDE_MAX_Z && z < dozens.minZ;
  const point = { x, z: isInGap ? dozens.minZ : z };
  return OUTSIDE_BOXES.find(({ box }) => isOn(point, box))?.spot ?? null;
}

/** A way across the layout, one unit long. */
export type LayoutDirection = { readonly x: number; readonly z: number };

/** How much more a step to the side counts than one the way you're going. */
const SIDEWAYS_COST = 2;

/** The nearest spot that way, or null at the edge. What's more to the side than ahead isn't that way. */
export function spotToward(
  spotId: string,
  direction: LayoutDirection,
): Spot | null {
  const from = spotPoint(spotId);
  let nearest: { spot: Spot; cost: number } | null = null;
  for (const spot of SPOTS) {
    const to = spotPoint(spot.id);
    const x = to.x - from.x;
    const z = to.z - from.z;
    const ahead = x * direction.x + z * direction.z;
    const aside = Math.abs(x * direction.z - z * direction.x);
    const cost = ahead + aside * SIDEWAYS_COST;
    if (
      ahead > 0 &&
      aside <= ahead &&
      (nearest === null || cost < nearest.cost)
    ) {
      nearest = { spot, cost };
    }
  }
  return nearest?.spot ?? null;
}
