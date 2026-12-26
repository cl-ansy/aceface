import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { spotPoint, ZEROS_TIP_X } from "@/lib/rouletteSpots";
import { ROULETTE_TABLE } from "@/lib/rouletteTable";
import { CAMERA_FOV } from "@/scene/common/cameras/TableCamera";
import {
  BAR_PX,
  BETS_PANEL_PX,
  HEADER_PX,
  MAX_DISTANCE,
  viewOf,
  viewPose,
} from "@/scene/roulette/camera/views";

const RING_POINTS = 24;
/** The plate over the bar's keys, and the gap under it. */
const PLATE_PX = 32;

const { felt, layout, wheel, ball } = ROULETTE_TABLE;

const SCREENS = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 844, height: 390 },
  { width: 667, height: 375 },
  { width: 932, height: 430 },
  { width: 430, height: 932 },
  { width: 390, height: 844 },
  { width: 375, height: 667 },
  { width: 360, height: 640 },
  { width: 320, height: 568 },
];

const LAYOUT_CORNERS = [
  ...[layout.zeros.minX, layout.columnBetsMaxX].flatMap((x) =>
    [layout.columnZs[0]!, layout.evenMoney.maxZ].map((z) => ({ x, z })),
  ),
  { x: ZEROS_TIP_X, z: spotPoint("0").z },
  { x: ZEROS_TIP_X, z: spotPoint("00").z },
].map(({ x, z }) => new Vector3(x, felt.y, z));

/** Round the pockets, out to where the wheel meets the bowl. */
const NUMBER_RING = Array.from({ length: RING_POINTS }, (_, index) => {
  const angle = (index * 2 * Math.PI) / RING_POINTS;
  const { radius, y } = ball.path[1]!;
  return new Vector3(
    wheel.x + Math.sin(angle) * radius,
    y,
    wheel.z + Math.cos(angle) * radius,
  );
});

/** The box these points fill on a screen, in its pixels. */
function screenBox(
  points: ReadonlyArray<Vector3>,
  isWatchingWheel: boolean,
  { width, height }: (typeof SCREENS)[number],
) {
  const camera = new PerspectiveCamera(CAMERA_FOV, width / height);
  const { position, target } = viewPose(
    viewOf(isWatchingWheel, { width, height }),
  );
  camera.position.copy(position);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const placed = points.map((point) => point.clone().project(camera));
  const xs = placed.map(({ x }) => ((x + 1) / 2) * width);
  const ys = placed.map(({ y }) => ((1 - y) / 2) * height);
  return {
    left: Math.min(...xs),
    right: width - Math.max(...xs),
    top: Math.min(...ys),
    bottom: height - Math.max(...ys),
  };
}

describe.each(SCREENS)("on a $width by $height screen", (screen) => {
  it.each([
    { what: "layout", points: LAYOUT_CORNERS, isWatchingWheel: false },
    { what: "wheel's numbers", points: NUMBER_RING, isWatchingWheel: true },
  ])("shows the $what clear of the HUD", ({ points, isWatchingWheel }) => {
    const { left, right, top, bottom } = screenBox(
      points,
      isWatchingWheel,
      screen,
    );

    expect(
      Math.min(left, right, top - HEADER_PX, bottom - BAR_PX),
    ).toBeGreaterThan(0);
  });
});

it("prints 19 to 36 clear of the bar's plate on the shortest phone", () => {
  const foot = new Vector3(
    layout.streetXs.at(-1),
    felt.y,
    layout.evenMoney.maxZ,
  );

  const { bottom } = screenBox([foot], false, { width: 320, height: 568 });

  expect(bottom).toBeGreaterThan(BAR_PX + PLATE_PX);
});

it("prints the layout clear of your bets on the tightest window that lists them", () => {
  const { right } = screenBox(LAYOUT_CORNERS, false, {
    width: 1280,
    height: 800,
  });

  expect(right).toBeGreaterThan(BETS_PANEL_PX);
});

it("has the zeros at the top of an upright screen", () => {
  const { position, target } = viewPose(
    viewOf(false, { width: 390, height: 844 }),
  );

  expect(position.x).toBeGreaterThan(target.x);
});

it("keeps a desktop window's view of the layout as it's resized", () => {
  expect(viewOf(false, { width: 1440, height: 900 })).toBe(
    viewOf(false, { width: 1200, height: 700 }),
  );
});

it("stays in reach on a window too short for the HUD", () => {
  const { distance } = viewOf(false, { width: 400, height: 200 });

  expect(distance).toBe(MAX_DISTANCE);
});
