import { MathUtils, Spherical, Vector3 } from "three";

import { ROULETTE_TABLE } from "@/lib/rouletteTable";
import type { OrbitPose } from "@/scene/common/cameras/orbit";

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

const { felt, layout, wheel } = ROULETTE_TABLE;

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
/** The wordmark and the corner, which the recent numbers are under. */
export const CORNER_PX = 48;
/** The recent numbers' tap area, at the left of the layout and the wheel. */
export const RECENT_NUMBERS_PX = 44;
export const RECENT_NUMBER_HEIGHT_PX = 28;
/** The list of your bets, at the right of the layout on a window that shows it there. */
export const BETS_PANEL_PX = 232;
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

/** About where the numbers are on the turning wheel. */
const WHEEL_TARGET = { x: wheel.x, y: 9.6, z: wheel.z + 1 };
const LAYOUT_MIDDLE = {
  x: (layout.zeros.minX + layout.columnBetsMaxX) / 2,
  z: ((layout.columnZs[0] ?? 0) + layout.evenMoney.maxZ) / 2,
};

// Each aims a little nearer the bar than the middle of what it shows, which
// lifts that clear of the bar.
const WHEEL_VIEW: View = {
  target: WHEEL_TARGET,
  azimuth: PLAYERS_SIDE,
  polar: POLAR,
  distance: 13,
};
/** From this shape on, `beside-wheel`, your bets are at the wheel's right. The rest have them above the bar. */
const BESIDE_WHEEL_RATIO = 3 / 2;
const OVER_BAR_WHEEL_DISTANCE = 20;
/** Toward the players, for 90px of lift clear of your bets. */
const OVER_BAR_WHEEL_Z = 96.92;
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

/** The wheel, lifted by the same pixels on every screen. */
function overBarWheelView(height: number): View {
  const distance = OVER_BAR_WHEEL_DISTANCE;
  return {
    ...WHEEL_VIEW,
    target: {
      ...WHEEL_TARGET,
      z: WHEEL_TARGET.z + (OVER_BAR_WHEEL_Z * distance) / height,
    },
    distance,
  };
}

/** The view of the wheel or the layout on a screen. The wheel's leaves room for your bets, down or not. On a phone the layout's follows the screen's height. */
export function viewOf(isWatchingWheel: boolean, screen: ScreenSize): View {
  const { width, height } = screen;
  if (isWatchingWheel) {
    return width / height >= BESIDE_WHEEL_RATIO
      ? WHEEL_VIEW
      : overBarWheelView(height);
  }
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
