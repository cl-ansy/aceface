import type { ChipDenomination } from "@/scene/blackjack/chips";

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
/** The old table's rack has a level floor. */
const OLD_RACK_FLOOR_Y = 9.062;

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
  feltEdgeRadius: 8.585,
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
    dealerEndZ: -6.19,
    playerEndZ: -3.71,
    dealerEndFloorY: OLD_RACK_FLOOR_Y,
    playerEndFloorY: OLD_RACK_FLOOR_Y,
  },
  dealerRow: { x: 0, z: -2.95 },
  shoeMouth: { x: 4.5, z: -3.8 },
  discardSpot: { x: -5.5, z: -4.5 },
  insuranceLocalZ: -1.15,
  purseShare: 0.7,
  rackFloat: [
    { denomination: 10_000, chips: 8 },
    { denomination: 5000, chips: 12 },
    { denomination: 1000, chips: 20 },
    { denomination: 500, chips: 26 },
    { denomination: 100, chips: 40 },
    { denomination: 50, chips: 44 },
    { denomination: 25, chips: 46 },
    { denomination: 10, chips: 48 },
    { denomination: 5, chips: 41 },
    { denomination: 5, chips: 47 },
    { denomination: 1, chips: 46 },
    { denomination: 1, chips: 43 },
  ],
};

/**
 * The Casino Collection's table in Blackjack.glb's Table and TableFelt, from
 * aceface-assets' table-measures.json (faa0021). The boxes were read off the
 * pack's print in a top-down render through the felt's UVs, and the felt's
 * edge off its outline in Blender. The stool keeps the old table's gap from
 * the rail's outer edge, 3.86. The dealer's row sits in front of the tray as
 * the old one did, the shoe's mouth out past the tray's front corner, the
 * discard on the felt beside the dealer's notch, and each purse on the felt.
 */
export const NEW_TABLE: TableMeasures = {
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
  shoeMouth: { x: 4.6, z: -2.3 },
  discardSpot: { x: -6.2, z: -5 },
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

export const TABLE_PARAM = "table";
export const TABLE_CHOICES = ["old", "new"] as const;
export type TableChoice = (typeof TABLE_CHOICES)[number];
export const DEFAULT_TABLE: TableChoice = "old";

const TABLES: Readonly<Record<TableChoice, TableMeasures>> = {
  old: OLD_TABLE,
  new: NEW_TABLE,
};

function isTableChoice(value: string | null): value is TableChoice {
  return TABLE_CHOICES.some((choice) => choice === value);
}

/** The table `?table=old|new` asks for, or the default. */
export function tableChoice(search: string): TableChoice {
  const value = new URLSearchParams(search).get(TABLE_PARAM);
  return isTableChoice(value) ? value : DEFAULT_TABLE;
}

/**
 * Picked once, when the module loads, since switching tables reloads the
 * page. Tests run in Node with no location, so they get the default unless
 * their setup stubs one.
 */
export const TABLE_CHOICE: TableChoice = tableChoice(
  globalThis.location?.search ?? "",
);

/** The table the scene lays out on. */
export const TABLE: TableMeasures = TABLES[TABLE_CHOICE];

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
