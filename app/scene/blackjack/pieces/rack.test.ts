import { describe, expect, it } from "vitest";

import { Vector3 } from "three";

import { CHIP_DENOMINATIONS } from "@/lib/chips";
import { TABLE } from "@/lib/table";
import { NO_JITTER } from "@/scene/blackjack/pieces/pose";
import type { Pose } from "@/scene/blackjack/pieces/pose";
import { poseMatrix } from "@/scene/blackjack/pieces/poseMatrix";
import {
  RACK_PLACES,
  rackFloat,
  trayPose,
} from "@/scene/blackjack/pieces/rack";
import { rimPoints } from "@/scene/blackjack/pieces/testing/layouts";
import { CHIP_THICKNESS } from "@/scene/common/meshes/chipModel";

// Positions are worked out in floating point.
const EPSILON = 1e-9;
// Rim points pass through a float32 matrix.
const RIM_EPSILON = 1e-5;

/** The rack's floor line, as distance along it from the dealer's end. */
function floorLine() {
  const { dealerEndZ, playerEndZ, dealerEndFloorY, playerEndFloorY } =
    TABLE.chipRack;
  const length = Math.hypot(
    playerEndZ - dealerEndZ,
    playerEndFloorY - dealerEndFloorY,
  );
  const alongZ = (playerEndZ - dealerEndZ) / length;
  const alongY = (playerEndFloorY - dealerEndFloorY) / length;
  return {
    length,
    along: (pose: Pose) =>
      (pose.z - dealerEndZ) * alongZ + (pose.y - dealerEndFloorY) * alongY,
    heightAt: (z: number) =>
      dealerEndFloorY +
      ((z - dealerEndZ) * (playerEndFloorY - dealerEndFloorY)) /
        (playerEndZ - dealerEndZ),
  };
}

/** The cosine of the most a rack chip leans, along its trough's sloping floor. */
const UPRIGHT_MIN = 0.95;

describe("rackFloat", () => {
  it("stands every chip over a trough's centre", () => {
    const offCentre = rackFloat().filter(
      ({ pose }) =>
        !TABLE.chipRack.troughXs.some((x) => Math.abs(pose.x - x) < EPSILON),
    );

    expect(offCentre).toEqual([]);
  });

  it("keeps every chip between its trough's ends", () => {
    const { along, length } = floorLine();

    const outside = rackFloat().filter(
      ({ pose }) =>
        along(pose) < -EPSILON ||
        along(pose) + CHIP_THICKNESS > length + EPSILON,
    );

    expect(outside).toEqual([]);
  });

  it("keeps chips in a trough at least a chip's thickness apart", () => {
    const { along } = floorLine();
    const byTrough = Map.groupBy(rackFloat(), ({ pose }) => pose.x);

    const crowded = [...byTrough.values()].filter((chips) => {
      const places = chips
        .map(({ pose }) => along(pose))
        .toSorted((a, b) => a - b);
      return places.some(
        (place, index) =>
          index > 0 &&
          place - (places[index - 1] ?? 0) < CHIP_THICKNESS - EPSILON,
      );
    });

    expect(crowded).toEqual([]);
  });

  it("sits no chip below its trough's floor", () => {
    const { heightAt } = floorLine();

    const sunk = rackFloat().filter(({ pose }) =>
      rimPoints(pose).some(
        (point) => point.y < heightAt(point.z) - RIM_EPSILON,
      ),
    );

    expect(sunk).toEqual([]);
  });

  it("stands every chip on its trough's floor", () => {
    const { heightAt } = floorLine();

    const floating = rackFloat().filter(
      ({ pose }) =>
        Math.min(
          ...rimPoints(pose).map((point) => point.y - heightAt(point.z)),
        ) > RIM_EPSILON,
    );

    expect(floating).toEqual([]);
  });

  // The mark on a chip's face reads upright with the chip's -z up.
  it("stands every chip with its mark upright", () => {
    const turned = rackFloat().filter(({ pose }) => {
      const markUp = new Vector3(0, 0, -1).transformDirection(
        poseMatrix(pose, NO_JITTER),
      );
      return markUp.y < UPRIGHT_MIN;
    });

    expect(turned).toEqual([]);
  });

  it("turns every chip's face to the players", () => {
    const away = rackFloat().filter(({ pose }) => {
      const face = new Vector3(0, 1, 0).transformDirection(
        poseMatrix(pose, NO_JITTER),
      );
      return face.z < UPRIGHT_MIN;
    });

    expect(away).toEqual([]);
  });
});

describe("trayPose", () => {
  it("leaves room in the trough for a whole stack coming in", () => {
    const { along, length } = floorLine();

    const overflowing = CHIP_DENOMINATIONS.filter(
      (denomination) =>
        along(trayPose(denomination, RACK_PLACES - 1)) + CHIP_THICKNESS >
        length + EPSILON,
    );

    expect(overflowing).toEqual([]);
  });
});
