export type TablePoint = { x: number; z: number };
export type Placement = TablePoint & { rotationY: number };

// Box centres on the felt, read off the table's base color through its UVs.
// Seat 1 is first base, at the dealer's left on the shoe's side (x > 0), per
// docs/rules.md section 4.
export const BETTING_BOXES: ReadonlyArray<TablePoint> = [
  { x: 5.24, z: -1.33 },
  { x: 3.7, z: -0.05 },
  { x: 1.89, z: 0.75 },
  { x: 0, z: 0.99 },
  { x: -1.89, z: 0.75 },
  { x: -3.7, z: -0.05 },
  { x: -5.24, z: -1.33 },
];

// The rail is an arc around this point, with one cup holder per seat set into
// it, in seat order. The seats spread along the rail wider than the boxes,
// which sit close to the dealer.
export const RAIL_CENTRE: TablePoint = { x: 0, z: -4.45 };
export const CUP_HOLDERS: ReadonlyArray<TablePoint> = [
  { x: 9.29, z: -4.19 },
  { x: 8.11, z: 0.52 },
  { x: 4.58, z: 3.73 },
  { x: 0, z: 4.84 },
  { x: -4.58, z: 3.73 },
  { x: -8.11, z: 0.52 },
  { x: -9.29, z: -4.19 },
];

// The padded top of the rail, measured off Blackjack.glb at the front centre
// line (docs/plans/phase-9-pack-models.md, Where things stand).
export const RAIL_TOP_Y = 9.6;

// Facing out from the rail's centre through the box, so the box's +x is its
// player's right and its -z points at the dealer.
export function boxPlacement(box: TablePoint): Placement {
  return {
    ...box,
    rotationY: Math.atan2(box.x - RAIL_CENTRE.x, box.z - RAIL_CENTRE.z),
  };
}

// Where the source pack's own scene puts its one stool, measured from the
// rail's centre.
const STOOL_DISTANCE = 14.68;

// Out from the rail's centre through the seat's cup holder, facing the table.
// The stool model's backrest points along +z, so rotationY turns +z away from
// the table.
export function stoolPlacement(cupHolder: TablePoint): Placement {
  const dx = cupHolder.x - RAIL_CENTRE.x;
  const dz = cupHolder.z - RAIL_CENTRE.z;
  const length = Math.hypot(dx, dz);
  return {
    x: RAIL_CENTRE.x + (dx / length) * STOOL_DISTANCE,
    z: RAIL_CENTRE.z + (dz / length) * STOOL_DISTANCE,
    rotationY: Math.atan2(dx, dz),
  };
}

const RACK_TROUGH_COUNT = 12;
const RACK_TROUGH_PITCH = 0.4808;

// The dealer's chip rack: troughs side by side across x, each running from
// the dealer's end to the players' end along z. Measured off the table mesh's
// vertices in Blackjack.glb: each trough's lowest line, from the outermost
// trough centred at x -2.644 to the one at 2.644, and the trough floors' ends.
export const CHIP_RACK = {
  troughXs: Array.from(
    { length: RACK_TROUGH_COUNT },
    (_, index) => (index - (RACK_TROUGH_COUNT - 1) / 2) * RACK_TROUGH_PITCH,
  ),
  floorY: 9.062,
  dealerEndZ: -6.19,
  playerEndZ: -3.71,
} as const;
