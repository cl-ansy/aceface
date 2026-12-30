import { MathUtils, Spherical, Vector3 } from "three";

import { ROULETTE_TABLE } from "@/lib/rouletteTable";
import type { OrbitPose } from "@/scene/common/cameras/orbit";
import { CAMERA_FOV } from "@/scene/common/cameras/TableCamera";

/** Where the camera looks, and from where. Angles are camera-controls': azimuth 0 is the players' side. */
export type View = {
  readonly target: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
  };
  readonly azimuth: number;
  readonly polar: number;
  readonly distance: number;
};

export type WheelView = View & {
  /** As near as the camera goes. */
  readonly closest: number;
  /** How far up the screen the wheel is moved, to the middle of what the HUD leaves. */
  readonly liftPx: number;
};

const { felt, layout, wheel, ball } = ROULETTE_TABLE;

const PLAYERS_SIDE = 0;
/** From the 2:1 boxes, so an upright phone has the zeros at the top. */
const LAYOUTS_END = MathUtils.degToRad(90);
const POLAR = MathUtils.degToRad(30);
const LAYOUTS_END_POLAR = MathUtils.degToRad(10);
const SHORT_SCREEN_POLAR = MathUtils.degToRad(20);

/** Under this height a screen is a phone's on its side. */
export const SHORT_SCREEN_PX = 480;
/** The header and the keys, with the plate above them, which the layout has to clear. */
export const HEADER_PX = 84;
export const BAR_PX = 128;
/** The plate over the bar's keys, which is in a row of its own on an upright screen. */
export const PLATE_PX = 32;
/** The wordmark and the corner, which the recent numbers are under. */
export const CORNER_PX = 48;
/** The recent numbers' tap area, at the left of the layout and the wheel. */
export const RECENT_NUMBERS_PX = 44;
export const RECENT_NUMBER_HEIGHT_PX = 28;
/** The list of your bets, at the right of the layout on a window that shows it there. */
export const BETS_PANEL_PX = 232;
/** What a phone on its side keeps clear at its left and right, at most. */
export const NOTCH_PX = 59;
/** The widest phone on its side with no notch. */
export const NOTCHLESS_WIDTH_PX = 667;
/** From this height up, the list above the bar during a spin has room for three and a half bets, and under it for two and a half. */
export const TALL_BETS_SCREEN_PX = 640;
/** The most of that list, and the table left between it and the bar. */
export const BETS_OVER_BAR = { height: 160, gap: 16 };
export const SHORT_BETS_OVER_BAR = { height: 126, gap: 8 };
export const MAX_DISTANCE = 40;
export const MAX_POLAR = MathUtils.degToRad(60);
/** How far the camera is from the layout when it fills a screen with no HUD. */
const UPRIGHT_FULL_DISTANCE = 9.46;
const SHORT_FULL_DISTANCE = 3.6;
/** A phone this short leaves too little room for the plate under 19 to 36. */
const SMALL_PHONE_PX = 600;
const SMALL_PHONE_SHARE = 1.03;

/** Where the wheel meets the bowl, just outside the numbers. */
export const NUMBER_RING = ball.path[1] ?? { radius: 0, y: 0 };
const WHEEL_TARGET = { x: wheel.x, y: NUMBER_RING.y, z: wheel.z };
const LAYOUT_MIDDLE = {
  x: (layout.zeros.minX + layout.columnBetsMaxX) / 2,
  z: ((layout.columnZs[0] ?? 0) + layout.evenMoney.maxZ) / 2,
};

/** From this shape on, `beside-wheel`, your bets are at the wheel's right. The rest have them above the bar. */
const BESIDE_WHEEL_RATIO = 3 / 2;
const BESIDE_WHEEL_DISTANCE = 13;
/** Short of straight down, where the lamp's reflection washes out some of the numbers. */
export const CLOSEST_POLAR = MathUtils.degToRad(20);
/** How much of the room the numbers fill at the closest. */
const CLOSEST_SHARE = 0.92;
/** How many times the closest distance the camera starts from, at the least. */
const START_RATIO = 1.25;
// Aims a little nearer the bar than the middle of the layout, which lifts it
// clear of the bar.
const LAYOUT_VIEW: View = {
  target: { x: LAYOUT_MIDDLE.x, y: felt.y, z: LAYOUT_MIDDLE.z + 0.3 },
  azimuth: PLAYERS_SIDE,
  polar: POLAR,
  distance: 10,
};
/** Toward the players: an upright screen leaves the racetrack off its far side, and a short one's keys are taller than its header. */
const UPRIGHT_TARGET_Z = LAYOUT_MIDDLE.z + 0.6;
const SHORT_TARGET_Z = LAYOUT_MIDDLE.z + 0.57;
/** Toward the 2:1 boxes: for the lean, and a screen's worth of pixels for the keys being taller than the header. */
const UPRIGHT_LEAN_X = 0.14;
const UPRIGHT_KEYS_X = 20.5;

export type ScreenSize = { readonly width: number; readonly height: number };

/** Whether the layout is seen from its end, with the zeros at the top. */
export function isUpright({ width, height }: ScreenSize): boolean {
  return width < height;
}

/** As close as the layout still fits between the header and the keys. */
function fittedDistance(fullDistance: number, height: number): number {
  const freeHeight = height - HEADER_PX - BAR_PX;
  return freeHeight > 0
    ? Math.min((fullDistance * height) / freeHeight, MAX_DISTANCE)
    : MAX_DISTANCE;
}

function uprightLayoutView(height: number): View {
  const share = height < SMALL_PHONE_PX ? SMALL_PHONE_SHARE : 1;
  const distance = fittedDistance(UPRIGHT_FULL_DISTANCE * share, height);
  return {
    target: {
      x:
        LAYOUT_MIDDLE.x + UPRIGHT_LEAN_X + (UPRIGHT_KEYS_X * distance) / height,
      y: felt.y,
      z: UPRIGHT_TARGET_Z,
    },
    azimuth: LAYOUTS_END,
    polar: LAYOUTS_END_POLAR,
    distance,
  };
}

export function isBesideWheel({ width, height }: ScreenSize): boolean {
  return width / height >= BESIDE_WHEEL_RATIO;
}

/** How far up a full list of your bets above the bar reaches. */
export function betsTopPx(screen: ScreenSize): number {
  const plateRowPx = isUpright(screen) ? PLATE_PX : 0;
  const bets =
    screen.height < TALL_BETS_SCREEN_PX ? SHORT_BETS_OVER_BAR : BETS_OVER_BAR;
  return BAR_PX + plateRowPx + bets.gap + bets.height;
}

/** How many pixels a unit across is at a distance of one. */
function focalPx(height: number): number {
  return height / 2 / Math.tan(MathUtils.degToRad(CAMERA_FOV / 2));
}

/** From how near the numbers fit in a circle of this radius. Tilted, they're less tall. */
function distanceToFit(radiusPx: number, height: number): number {
  return (NUMBER_RING.radius * focalPx(height)) / radiusPx;
}

/** How far under the wheel's axis the middle of the numbers is at the closest, since their near side looks larger. */
function closestSagPx(closest: number, height: number): number {
  const nearerBy = NUMBER_RING.radius * Math.sin(CLOSEST_POLAR);
  const halfDepth = NUMBER_RING.radius * Math.cos(CLOSEST_POLAR);
  return (
    (focalPx(height) * halfDepth * nearerBy) / (closest ** 2 - nearerBy ** 2)
  );
}

/** The wheel, with room for a full list of your bets, down or not. */
export function wheelView(screen: ScreenSize): WheelView {
  const { width, height } = screen;
  const isBeside = isBesideWheel(screen);
  // A short screen has no room to spare, and only its corners are taken.
  const topPx = height < SHORT_SCREEN_PX ? CORNER_PX : HEADER_PX;
  const footPx = isBeside ? BAR_PX : betsTopPx(screen);
  const hasNotch = height < SHORT_SCREEN_PX && width > NOTCHLESS_WIDTH_PX;
  const sidePx =
    (isBeside ? BETS_PANEL_PX : RECENT_NUMBERS_PX) + (hasNotch ? NOTCH_PX : 0);
  const freeRadiusPx = Math.min(
    (height - topPx - footPx) / 2,
    width / 2 - sidePx,
  );
  const furthestClosest = MAX_DISTANCE / START_RATIO;
  const closest =
    freeRadiusPx > 0
      ? Math.min(
          distanceToFit(freeRadiusPx * CLOSEST_SHARE, height),
          furthestClosest,
        )
      : furthestClosest;
  const start = closest * START_RATIO;
  return {
    target: WHEEL_TARGET,
    azimuth: PLAYERS_SIDE,
    polar: POLAR,
    distance: isBeside ? Math.max(start, BESIDE_WHEEL_DISTANCE) : start,
    closest,
    liftPx: (footPx - topPx) / 2 + closestSagPx(closest, height),
  };
}

/** The layout between the header and the keys. On a phone it follows the screen's height. */
export function layoutView(screen: ScreenSize): View {
  const { height } = screen;
  if (isUpright(screen)) {
    return uprightLayoutView(height);
  }
  return height < SHORT_SCREEN_PX
    ? {
        target: { x: LAYOUT_MIDDLE.x, y: felt.y, z: SHORT_TARGET_Z },
        azimuth: PLAYERS_SIDE,
        polar: SHORT_SCREEN_POLAR,
        distance: fittedDistance(SHORT_FULL_DISTANCE, height),
      }
    : LAYOUT_VIEW;
}

export function viewOf(isWatchingWheel: boolean, screen: ScreenSize): View {
  return isWatchingWheel ? wheelView(screen) : layoutView(screen);
}

export function viewPose({
  target,
  azimuth,
  polar,
  distance,
}: View): OrbitPose {
  const centre = new Vector3(target.x, target.y, target.z);
  return {
    position: new Vector3()
      .setFromSpherical(new Spherical(distance, polar, azimuth))
      .add(centre),
    target: centre,
  };
}
