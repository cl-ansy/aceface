import type { ChipDenomination } from "@/scene/blackjack/chips";

export type TablePoint = { x: number; z: number };
export type Placement = TablePoint & { rotationY: number };

/**
 * The dealer's chip rack: troughs side by side across x, each running from
 * the dealer's end to the players' end along z, with chips standing on edge
 * on its floor.
 */
export type ChipRack = {
  readonly troughXs: ReadonlyArray<number>;
  readonly floorY: number;
  readonly dealerEndZ: number;
  readonly playerEndZ: number;
};

/** What stands in one of the rack's troughs, from its dealer's end. */
export type RackRun = {
  readonly denomination: ChipDenomination;
  readonly chips: number;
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
   * Where the shoe's mouth stands: at the dealer's left, out past the rack's
   * front corner toward the end of the insurance line, where dealing guides
   * and casino photos put it.
   */
  readonly shoeMouth: TablePoint;
  /** The discard holder, at the dealer's right. */
  readonly discardSpot: TablePoint;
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

const OLD_RACK_TROUGH_COUNT = 12;
const OLD_RACK_TROUGH_PITCH = 0.4808;

/**
 * The table in Blackjack.glb's BlackjackTable. Its boxes were read off the
 * table's base color through its UVs, its rack off the mesh's vertices (each
 * trough's lowest line, from the outermost trough centred at x -2.644 to the
 * one at 2.644, and the trough floors' ends), and its rail off the mesh at
 * the front centre line (docs/plans/phase-9-pack-models.md, Where things
 * stand). The stool distance is where the source pack's own scene puts its
 * one stool.
 */
export const OLD_TABLE: TableMeasures = {
  feltY: 9.5,
  railCentre: { x: 0, z: -4.45 },
  railTopY: 9.6,
  railFrontRadius: 10.82,
  dealerEdgeZ: -6.296,
  bettingBoxes: [
    { x: 5.24, z: -1.33 },
    { x: 3.7, z: -0.05 },
    { x: 1.89, z: 0.75 },
    { x: 0, z: 0.99 },
    { x: -1.89, z: 0.75 },
    { x: -3.7, z: -0.05 },
    { x: -5.24, z: -1.33 },
  ],
  cupHolders: [
    { x: 9.29, z: -4.19 },
    { x: 8.11, z: 0.52 },
    { x: 4.58, z: 3.73 },
    { x: 0, z: 4.84 },
    { x: -4.58, z: 3.73 },
    { x: -8.11, z: 0.52 },
    { x: -9.29, z: -4.19 },
  ],
  stoolDistance: 14.68,
  chipRack: {
    troughXs: Array.from(
      { length: OLD_RACK_TROUGH_COUNT },
      (_, index) =>
        (index - (OLD_RACK_TROUGH_COUNT - 1) / 2) * OLD_RACK_TROUGH_PITCH,
    ),
    floorY: 9.062,
    dealerEndZ: -6.19,
    playerEndZ: -3.71,
  },
  dealerRow: { x: 0, z: -2.95 },
  shoeMouth: { x: 4.5, z: -3.8 },
  discardSpot: { x: -5.5, z: -4.5 },
  insuranceLocalZ: -1.15,
  purseShare: 0.7,
  rackFloat: [
    { denomination: 50, chips: 44 },
    { denomination: 50, chips: 38 },
    { denomination: 25, chips: 52 },
    { denomination: 25, chips: 47 },
    { denomination: 10, chips: 55 },
    { denomination: 10, chips: 50 },
    { denomination: 5, chips: 41 },
    { denomination: 5, chips: 53 },
    { denomination: 1, chips: 46 },
    { denomination: 1, chips: 58 },
    { denomination: 1, chips: 49 },
    { denomination: 1, chips: 43 },
  ],
};

/** The table the scene lays out on. */
export const TABLE: TableMeasures = OLD_TABLE;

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
