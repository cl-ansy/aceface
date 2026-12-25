import type { ChipDenomination } from "@/lib/chips";
import { TABLE } from "@/lib/table";
import { FACE_UP_ROLL } from "@/scene/blackjack/pieces/pose";
import type { Pose } from "@/scene/blackjack/pieces/pose";
import { CHIP_DIAMETER, CHIP_THICKNESS } from "@/scene/common/meshes/chipModel";

/** The places a rack trough has past its float for chips of one value going in or out at once. */
export const RACK_PLACES = 15;

/**
 * Standing on edge across a trough, tipped up from lying flat, so its face
 * is toward the players with the mark upright.
 */
const ON_EDGE_PITCH = Math.PI / 2;

/** The rack's troughs' shared floor line, from the dealer's end toward the players. */
function troughFloor() {
  const { dealerEndZ, playerEndZ, dealerEndFloorY, playerEndFloorY } =
    TABLE.chipRack;
  const length = Math.hypot(
    playerEndZ - dealerEndZ,
    playerEndFloorY - dealerEndFloorY,
  );
  return {
    length,
    alongZ: (playerEndZ - dealerEndZ) / length,
    alongY: (playerEndFloorY - dealerEndFloorY) / length,
  };
}

/**
 * The chip `slot` places from the dealer's end of a trough. On edge, a chip
 * rests on the trough's floor, and its base is the face toward the dealer.
 * Where the floor slopes, the chip tips with it, so a run stands face to
 * face along the floor.
 */
function troughPose(trough: number, slot: number): Pose {
  const x = TABLE.chipRack.troughXs[trough];
  if (x === undefined) {
    throw new Error(`The rack has no trough ${trough}`);
  }
  const { alongZ, alongY } = troughFloor();
  const along = slot * CHIP_THICKNESS;
  const radius = CHIP_DIAMETER / 2;
  return {
    x,
    y: TABLE.chipRack.dealerEndFloorY + along * alongY + radius * alongZ,
    z: TABLE.chipRack.dealerEndZ + along * alongZ - radius * alongY,
    yaw: 0,
    roll: FACE_UP_ROLL,
    pitch: ON_EDGE_PITCH - Math.asin(alongY),
  };
}

/** A chip of the rack's float. */
export type FloatChip = {
  readonly pose: Pose;
  readonly denomination: ChipDenomination;
  /** First or last in its trough, the only chips whose faces show. */
  readonly runEnd: boolean;
};

/** Every chip of the rack's float, where it stands. */
export function rackFloat(): ReadonlyArray<FloatChip> {
  return TABLE.rackFloat.flatMap(({ denomination, chips }, trough) =>
    Array.from({ length: chips }, (_, slot) => ({
      pose: troughPose(trough, slot),
      denomination,
      runEnd: slot === 0 || slot === chips - 1,
    })),
  );
}

/**
 * Where a chip of this denomination goes into the rack, or comes out of it:
 * the `index`th place past the float in the first trough holding it.
 */
export function trayPose(denomination: ChipDenomination, index: number): Pose {
  const trough = TABLE.rackFloat.findIndex(
    (run) => run.denomination === denomination,
  );
  const run = TABLE.rackFloat[trough];
  if (run === undefined) {
    throw new Error(`The rack holds no ${denomination} chips`);
  }
  return troughPose(trough, run.chips + index);
}
