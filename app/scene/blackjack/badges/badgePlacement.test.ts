import { PerspectiveCamera } from "three";
import { describe, expect, it } from "vitest";

import { TABLE } from "@/lib/table";
import { DEALER_BADGE_ANCHOR } from "@/scene/blackjack/badges/anchors";
import {
  badgePlacement,
  cameraView,
  FULL_SIZE_DISTANCE,
  namePlacement,
} from "@/scene/blackjack/badges/badgePlacement";
import type {
  NameHold,
  NameObstacles,
} from "@/scene/blackjack/badges/badgePlacement";
import { startView } from "@/scene/blackjack/badges/testing/startView";
import { railAzimuth, START_DISTANCE } from "@/scene/common/cameras/orbit";

const SIZE = { width: 1000, height: 500 };
const PHONE = { width: 390, height: 844 };
// The bottom bar's band on a 390x844 phone, up to the top of the title over
// the bar, both while betting and during play, measured in Chrome.
const PHONE_BOTTOM_BAR_HEIGHT = 120;

function cameraAt(z: number): PerspectiveCamera {
  const camera = new PerspectiveCamera(50, SIZE.width / SIZE.height, 0.5, 100);
  camera.position.set(0, 0, z);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}

function phoneStartView(azimuth: number): PerspectiveCamera {
  return startView(azimuth, START_DISTANCE.small, PHONE);
}

describe("badgePlacement", () => {
  it.each(TABLE.bettingBoxes)(
    "keeps the dealer's badge across a phone from the start view facing %o",
    (box) => {
      const placement = badgePlacement(
        DEALER_BADGE_ANCHOR,
        cameraView(phoneStartView(railAzimuth(box)), PHONE),
      );

      expect(placement?.x).toSatisfy((x: number) => x > 0 && x < PHONE.width);
    },
  );

  it.each(TABLE.bettingBoxes)(
    "keeps the dealer's badge above a phone's bottom bar from the start view facing %o",
    (box) => {
      const placement = badgePlacement(
        DEALER_BADGE_ANCHOR,
        cameraView(phoneStartView(railAzimuth(box)), PHONE),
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
        cameraView(startView(railAzimuth(box), distance, SIZE), SIZE),
      );

      expect(placement?.scale).toBe(1);
    },
  );

  it("puts a badge the camera looks straight at in the canvas's centre", () => {
    const placement = badgePlacement(
      { x: 0, y: 0, z: 0 },
      cameraView(cameraAt(10), SIZE),
    );

    expect(placement).toMatchObject({ x: 500, y: 250 });
  });

  it("puts a badge above the centre higher on the canvas", () => {
    const placement = badgePlacement(
      { x: 0, y: 1, z: 0 },
      cameraView(cameraAt(10), SIZE),
    );

    expect(placement?.y).toBeLessThan(250);
  });

  it("hides a badge behind the camera", () => {
    const placement = badgePlacement(
      { x: 0, y: 0, z: 20 },
      cameraView(cameraAt(10), SIZE),
    );

    expect(placement).toBeNull();
  });

  it("follows a camera whose matrices are behind its position", () => {
    const anchor = { x: 1, y: 0, z: 0 };
    const moved = cameraAt(10);
    const built = cameraAt(10);
    for (const camera of [moved, built]) {
      camera.position.set(3, 2, 8);
      camera.lookAt(0, 1, 0);
    }
    built.updateMatrixWorld();

    expect(badgePlacement(anchor, cameraView(moved, SIZE))).toEqual(
      badgePlacement(anchor, cameraView(built, SIZE)),
    );
  });

  it("halves a badge twice as far as the starting view", () => {
    const placement = badgePlacement(
      { x: 0, y: 0, z: 0 },
      cameraView(cameraAt(2 * FULL_SIZE_DISTANCE), SIZE),
    );

    expect(placement?.scale).toBeCloseTo(0.5);
  });

  it("keeps a badge closer than the starting view at full size", () => {
    const placement = badgePlacement(
      { x: 0, y: 0, z: 0 },
      cameraView(cameraAt(5), SIZE),
    );

    expect(placement?.scale).toBe(1);
  });
});

describe("namePlacement", () => {
  const PLATE = { width: 100, height: 20 };
  const EDGE_GAP = 8;
  const LEFTMOST = EDGE_GAP + PLATE.width / 2;
  // Close enough that a plate draws at full size.
  const view = cameraView(cameraAt(5), SIZE);

  /** The point in the camera's plane that lands `x` and `y` pixels into the canvas. */
  function at(x: number, y: number) {
    const unit = badgePlacement({ x: 1, y: 0, z: 0 }, view);
    const pixels = (unit?.x ?? 0) - SIZE.width / 2;
    return {
      x: (x - SIZE.width / 2) / pixels,
      y: (SIZE.height / 2 - y) / pixels,
      z: 0,
    };
  }

  /** Where a name goes with its anchor past the left edge, at mid height. */
  function heldAt(
    {
      isYours = false,
      box = at(200, 250),
      cardAreas = [],
      tags = [],
    }: Partial<Omit<NameHold, "obstacles"> & NameObstacles> = {},
    anchor = at(-60, 250),
  ) {
    return namePlacement(
      anchor,
      { isYours, box, obstacles: { cardAreas, tags } },
      PLATE,
      view,
    );
  }

  it("leaves a name that's on the canvas at its anchor", () => {
    expect(heldAt({}, at(300, 250))?.x).toBeCloseTo(300);
  });

  it("holds a name off the side while its box is on the canvas", () => {
    expect(heldAt()?.x).toBeCloseTo(LEFTMOST);
  });

  it("holds a name off the top the same way", () => {
    expect(heldAt({}, at(300, -30))?.y).toBeCloseTo(
      EDGE_GAP + PLATE.height / 2,
    );
  });

  it("lets a name go with a box that's off the canvas", () => {
    expect(heldAt({ box: at(-1, 250) })?.x).toBeCloseTo(-60);
  });

  it("holds yours with its box off the canvas", () => {
    expect(heldAt({ isYours: true, box: at(-1, 250) })?.x).toBeCloseTo(
      LEFTMOST,
    );
  });

  it("stops a name at the cards in its way", () => {
    const cards = [at(70, 200), at(170, 200), at(70, 300), at(170, 300)];

    expect(heldAt({ cardAreas: [cards] })?.x).toBeCloseTo(70 - PLATE.width / 2);
  });

  it("isn't stopped by cards above it", () => {
    const cards = [at(70, 100), at(170, 100), at(70, 200), at(170, 200)];

    expect(heldAt({ cardAreas: [cards] })?.x).toBeCloseTo(LEFTMOST);
  });

  it("stops a name at a bet tag in its way", () => {
    const TAG_WIDTH = 60;

    expect(heldAt({ tags: [at(90, 250)] })?.x).toBeCloseTo(
      90 - TAG_WIDTH / 2 - PLATE.width / 2,
    );
  });

  it("slides a name off a bet tag it only clips", () => {
    const placed = heldAt({ tags: [at(90, 230)] });

    expect(placed?.x).toBeCloseTo(LEFTMOST);
    expect(placed?.y).toBeGreaterThan(250);
  });

  it("doesn't slide a name off the top to clear cards", () => {
    const cards = [at(71, 19), at(171, 19), at(71, 300), at(171, 300)];
    const placed = heldAt({ cardAreas: [cards] }, at(-60, 12));

    expect(placed?.x).toBeCloseTo(71 - PLATE.width / 2);
    expect(placed?.y).toBeCloseTo(EDGE_GAP + PLATE.height / 2);
  });

  it("doesn't slide a name that a tag leaves whole", () => {
    // Its left edge is 4px inside the canvas, so only the edge's gap is lost.
    const placed = heldAt({ tags: [at(134, 232)] }, at(40, 250));

    expect(placed?.x).toBeCloseTo(54);
    expect(placed?.y).toBeCloseTo(250);
  });

  it("passes over a tag that's off the canvas", () => {
    expect(heldAt({ tags: [at(-40, 250)] })?.x).toBeCloseTo(LEFTMOST);
  });
});
