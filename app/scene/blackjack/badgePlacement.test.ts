import { PerspectiveCamera } from "three";
import { describe, expect, it } from "vitest";

import { BETTING_BOXES } from "@/lib/table";
import {
  badgePlacement,
  FULL_SIZE_DISTANCE,
} from "@/scene/blackjack/badgePlacement";
import { DEALER_BADGE_ANCHOR } from "@/scene/blackjack/layout";
import {
  ORBIT_TARGET,
  railAzimuth,
  startCameraPosition,
} from "@/scene/common/cameras/orbit";

const SIZE = { width: 1000, height: 500 };

function cameraAt(z: number): PerspectiveCamera {
  const camera = new PerspectiveCamera(50, SIZE.width / SIZE.height, 0.5, 100);
  camera.position.set(0, 0, z);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}

function startView(azimuth: number): PerspectiveCamera {
  const camera = new PerspectiveCamera(50, SIZE.width / SIZE.height, 0.5, 100);
  camera.position.copy(startCameraPosition(azimuth));
  camera.lookAt(ORBIT_TARGET.x, ORBIT_TARGET.y, ORBIT_TARGET.z);
  camera.updateMatrixWorld();
  return camera;
}

describe("badgePlacement", () => {
  it.each(BETTING_BOXES)(
    "draws the dealer's badge at full size from the start view facing %o",
    (box) => {
      const placement = badgePlacement(
        DEALER_BADGE_ANCHOR,
        startView(railAzimuth(box)),
        SIZE,
      );

      expect(placement?.scale).toBe(1);
    },
  );

  it("puts a badge the camera looks straight at in the canvas's centre", () => {
    const placement = badgePlacement({ x: 0, y: 0, z: 0 }, cameraAt(10), SIZE);

    expect(placement).toMatchObject({ x: 500, y: 250 });
  });

  it("puts a badge above the centre higher on the canvas", () => {
    const placement = badgePlacement({ x: 0, y: 1, z: 0 }, cameraAt(10), SIZE);

    expect(placement?.y).toBeLessThan(250);
  });

  it("hides a badge behind the camera", () => {
    const placement = badgePlacement({ x: 0, y: 0, z: 20 }, cameraAt(10), SIZE);

    expect(placement).toBeNull();
  });

  it("halves a badge twice as far as the starting view", () => {
    const placement = badgePlacement(
      { x: 0, y: 0, z: 0 },
      cameraAt(2 * FULL_SIZE_DISTANCE),
      SIZE,
    );

    expect(placement?.scale).toBeCloseTo(0.5);
  });

  it("keeps a badge closer than the starting view at full size", () => {
    const placement = badgePlacement({ x: 0, y: 0, z: 0 }, cameraAt(5), SIZE);

    expect(placement?.scale).toBe(1);
  });
});
