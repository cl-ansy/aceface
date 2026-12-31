import type { ChipDenomination } from "@/lib/chips";

export type TablePoint = { x: number; z: number };
export type Placement = TablePoint & { rotationY: number };

/**
 * The dealer's chip rack: troughs side by side across x, each running from
 * the dealer's end to the players' end along z, with chips standing on edge
 * on a floor that runs straight between its height at each end.
 */
export type ChipRack = {
  readonly troughXs: ReadonlyArray<number>;
  readonly dealerEndZ: number;
  readonly playerEndZ: number;
  readonly dealerEndFloorY: number;
  readonly playerEndFloorY: number;
};

/** What stands in one of the rack's troughs, from its dealer's end. */
export type RackRun = {
  readonly denomination: ChipDenomination;
  readonly chips: number;
};

/** The dealer's peeker, about its middle on the felt. */
export type PeekerMeasures = TablePoint & {
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  /** The left and back walls of the slot under its hood, from its middle. The slot is open to the right and to the players. */
  readonly slot: TablePoint;
};

/** The dealer's discard holder, by heights over the felt. Two walls meet in its back left corner, with a lid over it, and it's open to the right and to the players. */
export type DiscardHolderMeasures = {
  /** Where its lowest card lies. */
  readonly floor: number;
  readonly lidUnderside: number;
  readonly lidTop: number;
};

/** Everything the scene lays out by that's measured off a table model. */
export type TableMeasures = {
  readonly feltY: number;
  /** The rail is an arc round this point, with one cup holder per seat set into it. */
  readonly railCentre: TablePoint;
  /** The padded top of the rail, at the front centre line. */
  readonly railTopY: number;
  /** The rail's front edge, a circle round the rail centre that ends at the dealer's edge. */
  readonly railFrontRadius: number;
  /** The table's straight edge on the dealer's side. */
  readonly dealerEdgeZ: number;
  /** The nearest the felt's edge in front of the rail centre comes to it, where the wood band starts. */
  readonly feltEdgeRadius: number;
  /**
   * Box centres on the felt, in seat order. Seat 1 is first base, at the
   * dealer's left on the shoe's side (x > 0), per docs/rules.md section 4.
   */
  readonly bettingBoxes: ReadonlyArray<TablePoint>;
  /** In seat order. The seats spread along the rail wider than the boxes. */
  readonly cupHolders: ReadonlyArray<TablePoint>;
  /** From the rail centre to a stool. */
  readonly stoolDistance: number;
  readonly chipRack: ChipRack;
  /** The dealer's first two cards centre on this point, in front of the chip rack. */
  readonly dealerRow: TablePoint;
  /**
   * On the bare felt past the far corner of the dealer's up card, the side
   * their hand doesn't fan toward, a sliver of felt off the chip rack's rim.
   */
  readonly peeker: PeekerMeasures;
  /**
   * Where the shoe's mouth stands: at the dealer's left, out past the rack's
   * front corner toward the end of the insurance line, where dealing guides
   * and casino photos put it.
   */
  readonly shoeMouth: TablePoint;
  /** The middle of the pile in the discard holder, at the dealer's right, and its turn. */
  readonly discardSpot: Placement;
  readonly discardHolder: DiscardHolderMeasures;
  /** The dealer's shoulder, which a card swept to the discard holder circles. */
  readonly sweepCentre: TablePoint;
  /** Where a shuffle's piles stand: the open felt in front of the shoe's mouth, between the dealer's hand and first base's. */
  readonly shuffleSpot: TablePoint;
  /** On the insurance line, between a box and the dealer, in the box's frame. */
  readonly insuranceLocalZ: number;
  /** How far from the box toward its cup holder a seat's purse sits. */
  readonly purseShare: number;
  /**
   * What stands in each of the rack's troughs, from -x to +x: a decorative
   * float, since the game has no house bank to draw. Each run starts at the
   * dealer's end, with room left toward the players for chips coming in.
   */
  readonly rackFloat: ReadonlyArray<RackRun>;
};

/**
 * The Casino Collection's table in Blackjack.glb's TABLE_MESHES, from
 * aceface-assets' table-measures.json (faa0021). The boxes were read off the
 * pack's print in a top-down render through the felt's UVs, and the felt's
 * edge off its outline in Blender. The stool stands 3.86 out from the rail's
 * outer edge. The dealer's row and the peeker sit in front of the tray,
 * the shoe's mouth out past the tray's front corner, the discard holder on the
 * felt past its other end, and each purse on the felt.
 */
export const TABLE: TableMeasures = {
  feltY: 9.403,
  railCentre: { x: -0.007, z: -4.429 },
  railTopY: 9.59,
  railFrontRadius: 11.277,
  dealerEdgeZ: -6.85,
  feltEdgeRadius: 8.357,
  bettingBoxes: [
    { x: 5.09, z: -0.64 },
    { x: 3.71, z: 0.82 },
    { x: 1.97, z: 1.79 },
    { x: -0.01, z: 2.06 },
    { x: -2.02, z: 1.76 },
    { x: -3.79, z: 0.81 },
    { x: -5.06, z: -0.63 },
  ],
  cupHolders: [
    { x: 9.034, z: -2.859 },
    { x: 7.347, z: 1.064 },
    { x: 4.103, z: 3.781 },
    { x: 0.001, z: 4.765 },
    { x: -4.106, z: 3.778 },
    { x: -7.349, z: 1.054 },
    { x: -9.065, z: -2.859 },
  ],
  stoolDistance: 15.137,
  chipRack: {
    troughXs: [
      -2.475, -2.027, -1.577, -1.127, -0.675, -0.225, 0.225, 0.678, 1.128,
      1.578, 2.028, 2.478,
    ],
    dealerEndZ: -3.993,
    playerEndZ: -1.983,
    dealerEndFloorY: 8.899,
    playerEndFloorY: 9.06,
  },
  dealerRow: { x: 0, z: -1.09 },
  peeker: {
    x: -1.155,
    z: -1.5975,
    width: 0.95,
    depth: 0.345,
    height: 0.062,
    slot: { x: 0.01, z: -0.0645 },
  },
  shoeMouth: { x: 4.6, z: -2.3 },
  discardSpot: { x: -5.15, z: -3, rotationY: (17.7 * Math.PI) / 180 },
  discardHolder: { floor: 0.06, lidUnderside: 1.345, lidTop: 1.38 },
  sweepCentre: { x: 0, z: -7.5 },
  shuffleSpot: { x: 2.85, z: -0.95 },
  insuranceLocalZ: -1.25,
  purseShare: 0.55,
  rackFloat: [
    { denomination: 10_000, chips: 8 },
    { denomination: 5000, chips: 12 },
    { denomination: 1000, chips: 20 },
    { denomination: 500, chips: 26 },
    { denomination: 100, chips: 40 },
    { denomination: 50, chips: 40 },
    { denomination: 25, chips: 42 },
    { denomination: 10, chips: 38 },
    { denomination: 5, chips: 41 },
    { denomination: 5, chips: 47 },
    { denomination: 1, chips: 40 },
    { denomination: 1, chips: 43 },
  ],
};

// Facing out from the rail's centre through the box, so the box's +x is its
// player's right and its -z points at the dealer.
export function boxPlacement(box: TablePoint): Placement {
  return {
    ...box,
    rotationY: Math.atan2(
      box.x - TABLE.railCentre.x,
      box.z - TABLE.railCentre.z,
    ),
  };
}

// Out from the rail's centre through the seat's cup holder, facing the table.
// The stool model's backrest points along +z, so rotationY turns +z away from
// the table.
export function stoolPlacement(cupHolder: TablePoint): Placement {
  const { railCentre, stoolDistance } = TABLE;
  const dx = cupHolder.x - railCentre.x;
  const dz = cupHolder.z - railCentre.z;
  const length = Math.hypot(dx, dz);
  return {
    x: railCentre.x + (dx / length) * stoolDistance,
    z: railCentre.z + (dz / length) * stoolDistance,
    rotationY: Math.atan2(dx, dz),
  };
}
