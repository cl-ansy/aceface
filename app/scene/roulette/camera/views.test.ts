import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { spotPoint, ZEROS_TIP_X } from "@/lib/rouletteSpots";
import { ROULETTE_TABLE } from "@/lib/rouletteTable";
import { CAMERA_FOV } from "@/scene/common/cameras/TableCamera";
import { setViewLift } from "@/scene/common/cameras/viewLift";
import { SCREENS } from "@/scene/roulette/camera/testing";
import {
  BAR_PX,
  BETS_PANEL_PX,
  betsTopPx,
  CLOSEST_POLAR,
  CORNER_PX,
  HEADER_PX,
  MAX_DISTANCE,
  NOTCH_PX,
  NOTCHLESS_WIDTH_PX,
  PLATE_PX,
  RECENT_NUMBER_HEIGHT_PX,
  RECENT_NUMBERS_PX,
  viewOf,
  viewPose,
  wheelView,
} from "@/scene/roulette/camera/views";
import type { View } from "@/scene/roulette/camera/views";
import { MAX_COUNT, PHONE_COUNT } from "@/scene/roulette/hud/RecentNumbers";
import { HEADING_HIDDEN } from "@/scene/roulette/panels/Players";
import globalsCss from "@/styles/globals.css?raw";

const RING_POINTS = 24;
/** The lift is worked out for the closest, so the start is a little off. */
const OFF_CENTRE_SHARE = 0.05;
const REM_PX = 16;
/** The corner over the player list and your bets, and what they stop above. */
const AROUND_LIST_PX = 192;
const EIGHT_PLAYERS_PX = 236;
/** SPINS over the players' counts, with the gap under it. */
const SPINS_HEADING_PX = 21;
/** Your bets' title and total, and a bet, as large as a spin has them. */
const LIST_HEAD_PX = 48;
const BET_ROW_PX = 62;
/** Under this a screen shows the recent numbers it has room for. */
const SHORT_SCREEN_PX = 480;
/** `bar`. */
const BAR_BREAKPOINT_PX = 856;

const { felt, layout, wheel, ball } = ROULETTE_TABLE;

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

type Screen = (typeof SCREENS)[number];

/** What the wheel stays under. A short screen has only its corners taken. */
function wheelTopPx({ height }: Screen): number {
  return height < SHORT_SCREEN_PX ? CORNER_PX : HEADER_PX;
}

/** The box these points fill on a screen, in its pixels. */
function boxFrom(
  view: View,
  liftPx: number,
  points: ReadonlyArray<Vector3>,
  { width, height }: Screen,
) {
  const camera = new PerspectiveCamera(CAMERA_FOV, width / height);
  setViewLift(camera, liftPx, { width, height });
  const { position, target } = viewPose(view);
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

function screenBox(
  points: ReadonlyArray<Vector3>,
  isWatchingWheel: boolean,
  screen: Screen,
) {
  const liftPx = isWatchingWheel ? wheelView(screen).liftPx : 0;
  return boxFrom(viewOf(isWatchingWheel, screen), liftPx, points, screen);
}

/** The numbers where zooming in ends. */
function closestBox(screen: Screen) {
  const view = wheelView(screen);
  return boxFrom(
    { ...view, distance: view.closest, polar: CLOSEST_POLAR },
    view.liftPx,
    NUMBER_RING,
    screen,
  );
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
    const topPx = isWatchingWheel ? wheelTopPx(screen) : HEADER_PX;

    expect(Math.min(left, right, top - topPx, bottom - BAR_PX)).toBeGreaterThan(
      0,
    );
  });

  it.each([
    { what: "layout", points: LAYOUT_CORNERS, isWatchingWheel: false },
    { what: "wheel's numbers", points: NUMBER_RING, isWatchingWheel: true },
  ])(
    "shows the $what right of the recent numbers",
    ({ points, isWatchingWheel }) => {
      const notchPx = screen.height < SHORT_SCREEN_PX ? NOTCH_PX : 0;

      const { left } = screenBox(points, isWatchingWheel, screen);

      expect(left).toBeGreaterThan(notchPx + RECENT_NUMBERS_PX);
    },
  );
});

it.each(SCREENS.filter(({ height }) => height >= SHORT_SCREEN_PX))(
  "has every recent number clear of the bar's plate at $width by $height",
  ({ width, height }) => {
    const count = width < BAR_BREAKPOINT_PX ? PHONE_COUNT : MAX_COUNT;

    expect(CORNER_PX + count * RECENT_NUMBER_HEIGHT_PX).toBeLessThanOrEqual(
      height - BAR_PX - PLATE_PX,
    );
  },
);

describe("the recent numbers on a squarish window", () => {
  const [
    ,
    minWidthRatio,
    minHeightRatio,
    widthRatio,
    heightRatio,
    shortPx,
    shortWidthRatio,
    shortHeightRatio,
  ] = (
    /squarish \(@media \(aspect-ratio >= (\d+)\/(\d+)\) and \(\(aspect-ratio <= (\d+)\/(\d+)\) or \(\(height < (\d+)px\) and \(aspect-ratio <= (\d+)\/(\d+)\)\)\)\)/.exec(
      globalsCss,
    ) ?? []
  ).map(Number);
  const minRatio = minWidthRatio! / minHeightRatio!;
  const maxRatio = widthRatio! / heightRatio!;
  const maxShortRatio = shortWidthRatio! / shortHeightRatio!;

  function isHidden({ width, height }: (typeof SCREENS)[number]): boolean {
    const ratio = width / height;
    return (
      ratio >= minRatio &&
      ratio <= (height < shortPx! ? maxShortRatio : maxRatio)
    );
  }

  it.each(SCREENS)("still show at $width by $height", (screen) => {
    expect(isHidden(screen)).toBe(false);
  });

  it("are hidden where they'd cover bets", () => {
    expect(isHidden({ width: 620, height: 460 })).toBe(true);
  });

  it.each([
    { height: shortPx! - 1, ratio: maxShortRatio },
    { height: shortPx!, ratio: maxRatio },
  ])(
    "have room beside the layout just past the cutoff, $height high",
    ({ height, ratio }) => {
      const width = Math.floor(height * ratio) + 1;

      const { left } = screenBox(LAYOUT_CORNERS, false, { width, height });

      expect(left).toBeGreaterThan(RECENT_NUMBERS_PX);
    },
  );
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

describe("the smallest windows that list your bets beside the layout", () => {
  const [, minWidthRem, minHeight, ratioWidth, ratioHeight] = (
    /beside-layout \(@media \(width >= ([\d.]+)rem\) and \(height >= (\d+)px\) and \(aspect-ratio >= (\d+)\/(\d+)\)\)/.exec(
      globalsCss,
    ) ?? []
  ).map(Number);

  it("have the layout printed clear of the list", () => {
    const width = minWidthRem! * REM_PX;
    const height = (width * ratioHeight!) / ratioWidth!;

    const { right } = screenBox(LAYOUT_CORNERS, false, { width, height });

    expect(right).toBeGreaterThan(BETS_PANEL_PX);
  });

  const [, headingMinHeight] = (
    /\[@media\(height<(\d+)px\)\]:hidden/.exec(HEADING_HIDDEN) ?? []
  ).map(Number);

  it.each([
    { heading: "no heading", height: minHeight!, headingPx: 0 },
    {
      heading: "the SPINS heading",
      height: headingMinHeight!,
      headingPx: SPINS_HEADING_PX,
    },
  ])(
    "have room for two bets under eight players with $heading",
    ({ height, headingPx }) => {
      const listPx = EIGHT_PLAYERS_PX + headingPx;
      const rowsPx = height - AROUND_LIST_PX - listPx - LIST_HEAD_PX;

      expect(rowsPx).toBeGreaterThanOrEqual(2 * BET_ROW_PX);
    },
  );
});

describe("your bets during a spin", () => {
  const [, ratioWidth, ratioHeight] = (
    /beside-wheel \(@media \(aspect-ratio >= (\d+)\/(\d+)\)\)/.exec(
      globalsCss,
    ) ?? []
  ).map(Number);
  const minRatio = ratioWidth! / ratioHeight!;
  const isBesideWheel = ({ width, height }: (typeof SCREENS)[number]) =>
    width / height >= minRatio;

  it.each(SCREENS.filter((screen) => !isBesideWheel(screen)))(
    "stay under the wheel's numbers at $width by $height",
    (screen) => {
      const { bottom } = screenBox(NUMBER_RING, true, screen);

      expect(bottom).toBeGreaterThan(betsTopPx(screen));
    },
  );

  it.each(SCREENS.filter(({ width, height }) => width < height))(
    "stay under eight recent numbers at $width by $height",
    (screen) => {
      const numbersFootPx = CORNER_PX + PHONE_COUNT * RECENT_NUMBER_HEIGHT_PX;

      expect(screen.height - betsTopPx(screen)).toBeGreaterThanOrEqual(
        numbersFootPx,
      );
    },
  );

  it.each(SCREENS.filter(isBesideWheel))(
    "stay right of the wheel's numbers at $width by $height",
    (screen) => {
      const { width, height } = screen;
      const hasNotch = height < SHORT_SCREEN_PX && width > NOTCHLESS_WIDTH_PX;

      const { right } = screenBox(NUMBER_RING, true, screen);

      expect(right).toBeGreaterThan(BETS_PANEL_PX + (hasNotch ? NOTCH_PX : 0));
    },
  );

  describe.each(SCREENS)("with the wheel at $width by $height", (screen) => {
    const { width, height } = screen;
    const topPx = wheelTopPx(screen);
    const footPx = isBesideWheel(screen) ? BAR_PX : betsTopPx(screen);
    const notchPx =
      height < SHORT_SCREEN_PX && width > NOTCHLESS_WIDTH_PX ? NOTCH_PX : 0;

    it("leave the closest numbers in the middle of the room over them", () => {
      const { top, bottom } = closestBox(screen);

      expect(top - topPx).toBeCloseTo(bottom - footPx, 0);
    });

    it("are clear of the closest numbers, as the rest of the HUD is", () => {
      const { left, right, top, bottom } = closestBox(screen);
      const rightPx = isBesideWheel(screen) ? BETS_PANEL_PX + notchPx : 0;

      expect(
        Math.min(
          left - RECENT_NUMBERS_PX - notchPx,
          right - rightPx,
          top - topPx,
          bottom - footPx,
        ),
      ).toBeGreaterThan(0);
    });

    it("leave the numbers about in the middle at the start", () => {
      const { top, bottom } = screenBox(NUMBER_RING, true, screen);
      const offCentrePx = Math.abs(top - topPx - (bottom - footPx)) / 2;

      expect(offCentrePx / (height - topPx - footPx)).toBeLessThan(
        OFF_CENTRE_SHARE,
      );
    });
  });
});

it.each([...SCREENS, { width: 400, height: 200 }])(
  "leaves room to zoom in on the wheel at $width by $height",
  (screen) => {
    const { closest, distance } = wheelView(screen);

    expect(distance).toBeGreaterThan(closest);
  },
);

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
