import { PerspectiveCamera } from "three";
import { describe, expect, it } from "vitest";

import { TABLE } from "@/lib/table";
import {
  badgePlacement,
  FULL_SIZE_DISTANCE,
} from "@/scene/blackjack/badgePlacement";
import { DEALER_BADGE_ANCHOR } from "@/scene/blackjack/layout";
import {
  cameraPosition,
  orbitPose,
  railAzimuth,
  START_DISTANCE,
  START_POLAR,
} from "@/scene/common/cameras/orbit";

const SIZE = { width: 1000, height: 500 };
const PHONE = { width: 390, height: 844 };
// The bottom bar's band on a 390x844 phone: its top edge stands at about
// y 668 both while betting and during play, measured in headless Firefox.
const PHONE_BOTTOM_BAR_HEIGHT = 180;

function cameraAt(z: number): PerspectiveCamera {
  const camera = new PerspectiveCamera(50, SIZE.width / SIZE.height, 0.5, 100);
  camera.position.set(0, 0, z);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}

/** The start view as camera-controls builds it: turned to the target from the pose, then moved by the focal offset. */
function startView(
  azimuth: number,
  distance: number,
  size: { readonly width: number; readonly height: number },
): PerspectiveCamera {
  const camera = new PerspectiveCamera(50, size.width / size.height, 0.5, 100);
  const { position, target } = orbitPose(azimuth, distance);
  camera.position.copy(position);
  camera.lookAt(target);
  camera.position.copy(cameraPosition(distance, START_POLAR, azimuth));
  camera.updateMatrixWorld();
  return camera;
}

function phoneStartView(azimuth: number): PerspectiveCamera {
  return startView(azimuth, START_DISTANCE.narrow, PHONE);
}

describe("badgePlacement", () => {
  it.each(TABLE.bettingBoxes)(
    "keeps the dealer's badge across a phone from the start view facing %o",
    (box) => {
      const placement = badgePlacement(
        DEALER_BADGE_ANCHOR,
        phoneStartView(railAzimuth(box)),
        PHONE,
      );

      expect(placement?.x).toSatisfy((x: number) => x > 0 && x < PHONE.width);
    },
  );

  it.each(TABLE.bettingBoxes)(
    "keeps the dealer's badge above a phone's bottom bar from the start view facing %o",
    (box) => {
      const placement = badgePlacement(
        DEALER_BADGE_ANCHOR,
        phoneStartView(railAzimuth(box)),
        PHONE,
      );

      expect(placement?.y).toSatisfy(
        (y: number) => y > 0 && y < PHONE.height - PHONE_BOTTOM_BAR_HEIGHT,
      );
    },
  );

  it.each(
    Object.values(START_DISTANCE).flatMap((distance) =>
      TABLE.bettingBoxes.map((box, index) => ({
        distance,
        box,
        seat: index + 1,
      })),
    ),
  )(
    "opens the dealer's badge at full size from seat $seat's start view at $distance",
    ({ distance, box }) => {
      const placement = badgePlacement(
        DEALER_BADGE_ANCHOR,
        startView(railAzimuth(box), distance, SIZE),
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
