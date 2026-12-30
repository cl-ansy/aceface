// @vitest-environment happy-dom
import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";

import { ROULETTE_TABLE } from "@/lib/rouletteTable";
import { CAMERA_FOV } from "@/scene/common/cameras/TableCamera";
import { setViewLift } from "@/scene/common/cameras/viewLift";
import { createSpotFinder } from "@/scene/roulette/camera/layoutPointer";
import { SCREENS } from "@/scene/roulette/camera/testing";
import {
  BAR_PX,
  BETS_PANEL_PX,
  betsTopPx,
  CORNER_PX,
  NOTCH_PX,
  NOTCHLESS_WIDTH_PX,
  RECENT_NUMBERS_PX,
  SHORT_SCREEN_PX,
  viewOf,
  viewPose,
  wheelView,
} from "@/scene/roulette/camera/views";
import { viewSwitchPlace } from "@/scene/roulette/hud/viewSwitchPlace";

type Screen = (typeof SCREENS)[number];

/** Its size with each word, measured in Chrome. */
const WHEEL_BUTTON = { width: 83, height: 44 };
const LAYOUT_BUTTON = { width: 90, height: 44 };
/** `bar`. */
const BAR_BREAKPOINT_PX = 856;
/** Over a phone's home bar when it's on its side. */
const HOME_BAR_PX = 21;
const NO_INSETS = { left: 0, right: 0, bottom: 0 };
/** Places on the ball's path: the bowl's groove, and just outside the numbers. */
const GROOVE = 0;
const NUMBERS = 1;
const RING_POINTS = 90;
const SAMPLES = 8;

function insetsOf({ width, height }: Screen) {
  return height < SHORT_SCREEN_PX && width > NOTCHLESS_WIDTH_PX
    ? { left: NOTCH_PX, right: NOTCH_PX, bottom: HOME_BAR_PX }
    : NO_INSETS;
}

/** The button's box at a view's start. */
function placed(screen: Screen, isWheelInView: boolean) {
  const { width, height } = screen;
  const camera = new PerspectiveCamera(CAMERA_FOV, width / height);
  setViewLift(camera, isWheelInView ? wheelView(screen).liftPx : 0, screen);
  const { position, target } = viewPose(viewOf(isWheelInView, screen));
  camera.position.copy(position);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const button = isWheelInView ? LAYOUT_BUTTON : WHEEL_BUTTON;
  const { left, top } = viewSwitchPlace(
    isWheelInView,
    button,
    insetsOf(screen),
    camera,
    screen,
  );
  return {
    camera,
    box: { left, top, right: left + button.width, bottom: top + button.height },
  };
}

/** The bets under a grid of points over the box. */
function spotsUnder(
  { camera, box }: ReturnType<typeof placed>,
  { width, height }: Screen,
) {
  const canvas = document.createElement("div");
  vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, width, height),
  );
  const spotAt = createSpotFinder(camera, canvas);
  const steps = Array.from({ length: SAMPLES + 1 }, (_, n) => n / SAMPLES);
  return steps.flatMap((across) =>
    steps.flatMap((down) => {
      const spot = spotAt({
        clientX: box.left + (box.right - box.left) * across,
        clientY: box.top + (box.bottom - box.top) * down,
      });
      return spot === null ? [] : [spot.id];
    }),
  );
}

/** How many points round a ring of the wheel, by its place on the ball's path, are under the box. */
function ringPointsUnder(
  { camera, box }: ReturnType<typeof placed>,
  { width, height }: Screen,
  pathIndex: number,
): number {
  const { wheel, ball } = ROULETTE_TABLE;
  const { radius, y } = ball.path[pathIndex]!;
  return Array.from({ length: RING_POINTS }, (_, index) => {
    const angle = (index * 2 * Math.PI) / RING_POINTS;
    return new Vector3(
      wheel.x + Math.sin(angle) * radius,
      y,
      wheel.z + Math.cos(angle) * radius,
    ).project(camera);
  }).filter((point) => {
    const left = ((point.x + 1) / 2) * width;
    const top = ((1 - point.y) / 2) * height;
    return (
      left > box.left && left < box.right && top > box.top && top < box.bottom
    );
  }).length;
}

const VIEWS = SCREENS.flatMap((screen) =>
  [false, true].map((isWheelInView) => ({
    ...screen,
    view: isWheelInView ? "wheel" : "layout",
    isWheelInView,
  })),
);

describe.each(VIEWS)(
  "on the $view at $width by $height",
  ({ width, height, isWheelInView }) => {
    const screen = { width, height };

    it("is inside what the HUD leaves", () => {
      const { box } = placed(screen, isWheelInView);
      const insets = insetsOf(screen);
      const isBeside = width / height >= 3 / 2;
      const hasSideList = isBeside || width >= BAR_BREAKPOINT_PX;
      const footPx = isBeside ? BAR_PX : betsTopPx(screen);

      expect(
        Math.min(
          box.left - insets.left - RECENT_NUMBERS_PX,
          width - box.right - insets.right - (hasSideList ? BETS_PANEL_PX : 0),
          box.top - (height < SHORT_SCREEN_PX ? 0 : CORNER_PX),
          height - box.bottom - insets.bottom - footPx,
        ),
      ).toBeGreaterThanOrEqual(0);
    });

    it("covers no bet", () => {
      expect(spotsUnder(placed(screen, isWheelInView), screen)).toEqual([]);
    });

    it("covers none of the wheel's numbers", () => {
      expect(
        ringPointsUnder(placed(screen, isWheelInView), screen, NUMBERS),
      ).toBe(0);
    });
  },
);

/** Where the print comes near the left edge, from squarish to where there's room beside it, and a phone with a notch. */
it.each([
  { width: 960, height: 900 },
  { width: 960, height: 940 },
  { width: 960, height: 960 },
  { width: 900, height: 900 },
  { width: 1000, height: 900 },
  { width: 800, height: 700 },
  { width: 480, height: 480 },
  { width: 576, height: 480 },
  { width: 577, height: 480 },
  { width: 719, height: 480 },
  { width: 720, height: 480 },
  { width: 479, height: 479 },
  { width: 620, height: 460 },
  { width: 838, height: 479 },
  { width: 839, height: 479 },
  { width: 905, height: 479 },
  { width: 640, height: 360 },
  { width: 740, height: 360 },
])("covers no bet on the layout at $width by $height", (screen) => {
  expect(spotsUnder(placed(screen, false), screen)).toEqual([]);
});

it("leaves the ball in sight on an upright phone", () => {
  const screen = { width: 390, height: 844 };

  expect(ringPointsUnder(placed(screen, true), screen, GROOVE)).toBe(0);
});

it.each([
  {
    what: "off the screen",
    at: new Vector3(5, 14, 0),
    to: new Vector3(5, 8, -0.5),
  },
  {
    what: "behind the camera",
    at: new Vector3(5, 10, 0),
    to: new Vector3(10, 10, -5),
  },
])("is held at the edge toward a place $what", ({ at, to }) => {
  const camera = new PerspectiveCamera(CAMERA_FOV, 1440 / 900);
  camera.position.copy(at);
  camera.lookAt(to);
  camera.updateMatrixWorld();

  const { left } = viewSwitchPlace(false, WHEEL_BUTTON, NO_INSETS, camera, {
    width: 1440,
    height: 900,
  });

  expect(left).toBe(RECENT_NUMBERS_PX);
});
