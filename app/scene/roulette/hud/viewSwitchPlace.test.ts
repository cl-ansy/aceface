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
  viewOf,
  viewPose,
  wheelView,
} from "@/scene/roulette/camera/views";
import {
  freeArea,
  NOTCH_TIP_PX,
  viewSwitchPlace,
} from "@/scene/roulette/hud/viewSwitchPlace";

type Screen = (typeof SCREENS)[number];

const HEIGHT_PX = 44;
/** `bar`. */
const BAR_BREAKPOINT_PX = 856;
const SHORT_SCREEN_PX = 480;
/** Over a phone's home bar when it's on its side. */
const HOME_BAR_PX = 21;
const RING_POINTS = 90;
const SAMPLES = 8;

/** The button's widths with each word, measured in Chrome, with the letter where a mouse has it. */
function widthPx({ width, height }: Screen, isWheelInView: boolean): number {
  if (height < SHORT_SCREEN_PX) {
    return isWheelInView ? 52 : 47;
  }
  if (width >= BAR_BREAKPOINT_PX) {
    return isWheelInView ? 104 : 98;
  }
  return isWheelInView ? 67 : 61;
}

function insetsOf({ width, height }: Screen) {
  const hasNotch = height < SHORT_SCREEN_PX && width > NOTCHLESS_WIDTH_PX;
  return {
    left: hasNotch ? NOTCH_PX : 0,
    right: hasNotch ? NOTCH_PX : 0,
    bottom: hasNotch ? HOME_BAR_PX : 0,
  };
}

/** The camera at a view's start, and the box round the button and its notch there. */
function placed(screen: Screen, isWheelInView: boolean) {
  const { width, height } = screen;
  const camera = new PerspectiveCamera(CAMERA_FOV, width / height);
  setViewLift(camera, isWheelInView ? wheelView(screen).liftPx : 0, screen);
  const { position, target } = viewPose(viewOf(isWheelInView, screen));
  camera.position.copy(position);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const button = { width: widthPx(screen, isWheelInView), height: HEIGHT_PX };
  const { left, top, notchSide } = viewSwitchPlace(
    isWheelInView,
    button,
    freeArea(screen, insetsOf(screen)),
    camera,
    screen,
  );
  const tipAt = (side: typeof notchSide) =>
    side === notchSide ? NOTCH_TIP_PX : 0;
  return {
    camera,
    box: {
      left: left - tipAt("left"),
      top: top - tipAt("top"),
      right: left + button.width + tipAt("right"),
      bottom: top + button.height + tipAt("bottom"),
    },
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

/** How many points round the wheel's numbers are under the box. */
function ringPointsUnder(
  { camera, box }: ReturnType<typeof placed>,
  { width, height }: Screen,
): number {
  const { wheel, ball } = ROULETTE_TABLE;
  const { radius, y } = ball.path[1]!;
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
          box.top - CORNER_PX,
          height - box.bottom - insets.bottom - footPx,
        ),
      ).toBeGreaterThan(0);
    });

    it("covers no bet", () => {
      expect(spotsUnder(placed(screen, isWheelInView), screen)).toEqual([]);
    });

    it("covers none of the wheel's numbers", () => {
      expect(ringPointsUnder(placed(screen, isWheelInView), screen)).toBe(0);
    });
  },
);

it("stands right of the wheel on the shortest phone on its side", () => {
  const { box } = placed({ width: 667, height: 375 }, true);

  expect(box.left).toBeGreaterThan(667 / 2);
});

it("is at the side a wheel behind the camera is on", () => {
  const screen = { width: 1440, height: 900 };
  const camera = new PerspectiveCamera(CAMERA_FOV, 1440 / 900);
  camera.position.set(5, 14, 0);
  camera.lookAt(10, 12, -5);
  camera.updateMatrixWorld();

  const { left } = viewSwitchPlace(
    false,
    { width: 98, height: HEIGHT_PX },
    freeArea(screen, { left: 0, right: 0, bottom: 0 }),
    camera,
    screen,
  );

  expect(left).toBeLessThan(screen.width / 2);
});
