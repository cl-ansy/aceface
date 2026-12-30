import type { Pocket } from "@aceface/engine/roulette";

import type { TablePoint } from "@/lib/table";

/** The box round the felt's flat top, which is L-shaped, so this takes in the corner the wheel stands in. */
export type FeltBounds = {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
};

/** The printed lines of the betting layout. The zeros' end faces the wheel (-x), and the outside bets are on the players' side (+z). */
export type RouletteLayout = {
  /**
   * The lines across the layout, from the zeros to the 2:1 boxes, with 1-2-3
   * between the first two. The dozens' edges are every fourth one and the
   * even-money boxes' every second.
   */
  readonly streetXs: ReadonlyArray<number>;
  /** The lines along the layout, from the dealer's side: round the 3s, the 2s and the 1s. */
  readonly columnZs: ReadonlyArray<number>;
  /** The straight part of the zeros' boxes, up to the first street line. 00 is on the dealer's side of `splitZ`. */
  readonly zeros: { readonly minX: number; readonly splitZ: number };
  /** The far edge of the 2:1 boxes, which start at the last street line. */
  readonly columnBetsMaxX: number;
  readonly dozens: { readonly minZ: number; readonly maxZ: number };
  readonly evenMoney: { readonly minZ: number; readonly maxZ: number };
};

/** Where the wheel stands, on its axis at its base. */
export type RouletteWheel = TablePoint & {
  readonly y: number;
  /** The numbers clockwise from above. */
  readonly pockets: ReadonlyArray<Pocket>;
  /**
   * The angle of the first pocket's middle on an unturned wheel, as
   * Math.atan2(x, z) from the axis, so turning the wheel by rotation.y adds
   * to it. Each pocket after it is 2π / 38 less.
   */
  readonly firstPocketAngle: number;
};

/** The bowl's chrome deflectors, the first at angle 0. */
export type Deflectors = {
  /** The angle from one to the next. */
  readonly spacing: number;
  /** How far the ball's centre has to be from one's middle to pass it, either way. */
  readonly clearance: number;
  /** Where the ball's centre is while it passes them. */
  readonly minRadius: number;
  readonly maxRadius: number;
};

/** The ball's centre, out from the wheel's axis. */
export type BallPathPoint = { readonly radius: number; readonly y: number };

export type RouletteMeasures = {
  readonly felt: FeltBounds & { readonly y: number };
  readonly layout: RouletteLayout;
  readonly wheel: RouletteWheel;
  readonly ball: {
    readonly radius: number;
    /**
     * Straight between points: running in the bowl's groove, where the bowl's
     * slope meets the wheel's, the slope's foot at the pockets' outer wall,
     * and at rest in a pocket. The first leg passes through the bowl's
     * deflectors. The last is only clear in the middle of a pocket, so the
     * ball has to turn with the wheel by then.
     */
    readonly path: ReadonlyArray<BallPathPoint>;
    /** From this height up, the ball's centre can be over a divider between two pockets. */
    readonly dividerY: number;
  };
  readonly deflectors: Deflectors;
};

/**
 * The Casino Collection's roulette table in Roulette.glb's ROULETTE_MESHES,
 * from aceface-assets' roulette-measures.json (d512247). The layout's lines
 * were read off the pack's print in a top-down render, and the deflectors and
 * the dividers' height were measured from the GLB.
 */
export const ROULETTE_TABLE: RouletteMeasures = {
  felt: { y: 8.705, minX: -11.88, maxX: 9.742, minZ: -6.07, maxZ: 3.63 },
  layout: {
    streetXs: [
      0.167, 0.8, 1.447, 2.08, 2.704, 3.354, 3.988, 4.618, 5.26, 5.9, 6.538,
      7.165, 7.82,
    ],
    columnZs: [-0.946, -0.226, 0.515, 1.255],
    zeros: { minX: -0.26, splitZ: 0.148 },
    columnBetsMaxX: 8.43,
    dozens: { minZ: 1.342, maxZ: 1.931 },
    evenMoney: { minZ: 1.931, maxZ: 2.64 },
  },
  wheel: {
    x: -7.534,
    y: 9.117,
    z: 1.401,
    pockets: [
      "0",
      "28",
      "9",
      "26",
      "30",
      "11",
      "7",
      "20",
      "32",
      "17",
      "5",
      "22",
      "34",
      "15",
      "3",
      "24",
      "36",
      "13",
      "1",
      "00",
      "27",
      "10",
      "25",
      "29",
      "12",
      "8",
      "19",
      "31",
      "18",
      "6",
      "21",
      "33",
      "16",
      "4",
      "23",
      "35",
      "14",
      "2",
    ],
    firstPocketAngle: 3.0589,
  },
  ball: {
    radius: 0.095,
    path: [
      { radius: 3.382, y: 9.876 },
      { radius: 2.605, y: 9.529 },
      { radius: 2.083, y: 9.346 },
      { radius: 2.019, y: 9.28 },
    ],
    dividerY: 9.39,
  },
  deflectors: {
    spacing: Math.PI / 4,
    clearance: Math.PI / 36,
    minRadius: 2.8,
    maxRadius: 3.26,
  },
};

/** The angle of a pocket's middle on an unturned wheel, measured as `firstPocketAngle` is. */
export function pocketAngle(pocket: Pocket): number {
  const { pockets, firstPocketAngle } = ROULETTE_TABLE.wheel;
  return (
    firstPocketAngle - (pockets.indexOf(pocket) * 2 * Math.PI) / pockets.length
  );
}
