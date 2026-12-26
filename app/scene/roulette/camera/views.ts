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
const LAYOUTS_END_POLAR = MathUtils.degToRad(20);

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
const UPRIGHT_WHEEL_VIEW: View = { ...WHEEL_VIEW, distance: 20 };
const LAYOUT_VIEW: View = {
  target: { x: LAYOUT_MIDDLE.x, y: felt.y, z: LAYOUT_MIDDLE.z + 0.3 },
  azimuth: PLAYERS_SIDE,
  polar: POLAR,
  distance: 10,
};
const UPRIGHT_LAYOUT_VIEW: View = {
  target: { x: LAYOUT_MIDDLE.x + 0.8, y: felt.y, z: LAYOUT_MIDDLE.z },
  azimuth: LAYOUTS_END,
  polar: LAYOUTS_END_POLAR,
  distance: 14,
};

/** The view of the wheel or the layout, on a screen that's upright or not. */
export function viewOf(isWatchingWheel: boolean, isUpright: boolean): View {
  if (isWatchingWheel) {
    return isUpright ? UPRIGHT_WHEEL_VIEW : WHEEL_VIEW;
  }
  return isUpright ? UPRIGHT_LAYOUT_VIEW : LAYOUT_VIEW;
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
