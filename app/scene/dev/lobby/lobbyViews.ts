import { MathUtils, Spherical, Vector3 } from "three";

import { LOBBY } from "@/lib/lobby";
import type { Placement } from "@/lib/table";
import { LARGE_VIEWPORT_QUERY } from "@/lib/viewport";
import { seatHomeAzimuth } from "@/scene/blackjack/badges/anchors";
import {
  AZIMUTH_LIMIT,
  cameraPosition,
  DEFAULT_AZIMUTH,
  MAX_DISTANCE as BLACKJACK_MAX_DISTANCE,
  MAX_POLAR as BLACKJACK_MAX_POLAR,
  START_DISTANCE,
  START_POLAR,
} from "@/scene/common/cameras/orbit";
import type { OrbitPose } from "@/scene/common/cameras/orbit";
import { CAMERA_FOV } from "@/scene/common/cameras/TableCamera";
import {
  isUpright,
  MAX_DISTANCE as ROULETTE_MAX_DISTANCE,
  MAX_POLAR as ROULETTE_MAX_POLAR,
  viewOf,
  viewPose,
} from "@/scene/roulette/camera/views";
import type { ScreenSize } from "@/scene/roulette/camera/views";

import type { GameName } from "../../../../apiContract.ts";

export type TableView = {
  readonly label: string;
  /** In the table's own frame. */
  readonly pose: (screen: ScreenSize) => OrbitPose;
};

function startDistance(): number {
  return window.matchMedia(LARGE_VIEWPORT_QUERY).matches
    ? START_DISTANCE.large
    : START_DISTANCE.small;
}

/** What TableControls shows, whose focal offset moves the camera without turning it. */
function blackjackPose(
  distance: number,
  polar: number,
  azimuth: number,
): OrbitPose {
  const position = cameraPosition(distance, polar, azimuth);
  const back = new Vector3().setFromSpherical(
    new Spherical(distance, polar, azimuth),
  );
  return { position, target: position.clone().sub(back) };
}

/** Each table's views, the one you come to first. */
export const TABLE_VIEWS: Readonly<
  Record<GameName, readonly [TableView, ...ReadonlyArray<TableView>]>
> = {
  blackjack: [
    {
      label: "Seat 4",
      pose: () =>
        blackjackPose(startDistance(), START_POLAR, seatHomeAzimuth(4)),
    },
    {
      label: "Seat 1",
      pose: () =>
        blackjackPose(startDistance(), START_POLAR, seatHomeAzimuth(1)),
    },
    {
      label: "Seat 7",
      pose: () =>
        blackjackPose(startDistance(), START_POLAR, seatHomeAzimuth(7)),
    },
    {
      label: "Low",
      pose: () =>
        blackjackPose(startDistance(), BLACKJACK_MAX_POLAR, DEFAULT_AZIMUTH),
    },
    {
      label: "Far",
      pose: () =>
        blackjackPose(BLACKJACK_MAX_DISTANCE, START_POLAR, DEFAULT_AZIMUTH),
    },
    {
      label: "Side",
      pose: () =>
        blackjackPose(
          BLACKJACK_MAX_DISTANCE,
          BLACKJACK_MAX_POLAR,
          AZIMUTH_LIMIT,
        ),
    },
  ],
  roulette: [
    { label: "Bets", pose: (screen) => viewPose(viewOf(false, screen)) },
    { label: "Wheel", pose: (screen) => viewPose(viewOf(true, screen)) },
    {
      label: "Low",
      pose: (screen) =>
        viewPose({ ...viewOf(true, screen), polar: ROULETTE_MAX_POLAR }),
    },
    {
      label: "Far",
      pose: (screen) =>
        viewPose({
          ...viewOf(false, screen),
          distance: ROULETTE_MAX_DISTANCE,
        }),
    },
    {
      label: "Far low",
      pose: (screen) =>
        viewPose({
          ...viewOf(true, screen),
          polar: ROULETTE_MAX_POLAR,
          distance: ROULETTE_MAX_DISTANCE,
        }),
    },
  ],
};

/** A table's view in the lobby's axes. */
export function placedPose(
  { position, target }: OrbitPose,
  { x, z, rotationY }: Placement,
): OrbitPose {
  const place = (point: Vector3) =>
    point
      .clone()
      .applyAxisAngle(new Vector3(0, 1, 0), rotationY)
      .add(new Vector3(x, 0, z));
  return { position: place(position), target: place(target) };
}

export function arrivalPose(screen: ScreenSize): OrbitPose {
  const { position, target } =
    LOBBY.arrival[isUpright(screen) ? "phone" : "desktop"];
  return {
    position: new Vector3(position.x, position.y, position.z),
    target: new Vector3(target.x, target.y, target.z),
  };
}

const ROW_POLAR = MathUtils.degToRad(62);
const ROW_TARGET_Y = 6;

/** Stands back until a row of tables this wide fits across the screen. */
export function rowPose(rowWidth: number, screen: ScreenSize): OrbitPose {
  const tanAcross =
    Math.tan(MathUtils.degToRad(CAMERA_FOV / 2)) *
    (screen.width / screen.height);
  const target = new Vector3(0, ROW_TARGET_Y, 0);
  return {
    position: new Vector3()
      .setFromSpherical(new Spherical(rowWidth / 2 / tanAcross, ROW_POLAR, 0))
      .add(target),
    target,
  };
}
