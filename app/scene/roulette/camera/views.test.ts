import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { ROULETTE_TABLE } from "@/lib/rouletteTable";
import { CAMERA_FOV } from "@/scene/common/cameras/TableCamera";
import { viewOf, viewPose } from "@/scene/roulette/camera/views";

/** The top corner and the recent numbers under the wordmark. */
const HEADER_PX = 84;
/** The keys and the plate above them. */
const BAR_PX = 120;
const RING_POINTS = 24;

const { felt, layout, wheel, ball } = ROULETTE_TABLE;

const SCREENS = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 844, height: 390 },
  { width: 390, height: 844 },
  { width: 360, height: 640 },
  { width: 320, height: 568 },
];

const LAYOUT_CORNERS = [layout.zeros.minX, layout.columnBetsMaxX].flatMap((x) =>
  [layout.columnZs[0]!, layout.evenMoney.maxZ].map(
    (z) => new Vector3(x, felt.y, z),
  ),
);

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
    viewOf(isWatchingWheel, width < height),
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

it("has the zeros at the top of an upright screen", () => {
  const { position, target } = viewPose(viewOf(false, true));

  expect(position.x).toBeGreaterThan(target.x);
});
