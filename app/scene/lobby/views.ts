import { Vector3 } from "three";

import { ARRIVAL_VIEWS } from "@/lib/lobby";
import type { ArrivalView } from "@/lib/lobby";
import { LARGE_VIEWPORT_QUERY } from "@/lib/viewport";
import {
  cameraPosition,
  DEFAULT_AZIMUTH,
  orbitPose,
  START_DISTANCE,
  START_POLAR,
} from "@/scene/common/cameras/orbit";
import type { OrbitPose } from "@/scene/common/cameras/orbit";
import {
  isUpright,
  SHORT_SCREEN_PX,
  viewOf,
  viewPose,
} from "@/scene/roulette/camera/views";
import type { ScreenSize } from "@/scene/roulette/camera/views";

import type { GameName } from "../../../apiContract.ts";

/** Where TableControls starts a spectator. Its focal offset moves the camera without turning it. */
function blackjackStart(): OrbitPose {
  const distance = window.matchMedia(LARGE_VIEWPORT_QUERY).matches
    ? START_DISTANCE.large
    : START_DISTANCE.small;
  const orbit = orbitPose(DEFAULT_AZIMUTH, distance);
  const position = cameraPosition(distance, START_POLAR, DEFAULT_AZIMUTH);
  return {
    position,
    target: orbit.target.add(position).sub(orbit.position),
  };
}

const START_POSES: Readonly<
  Record<GameName, (screen: ScreenSize) => OrbitPose>
> = {
  blackjack: blackjackStart,
  roulette: (screen) => viewPose(viewOf(false, screen)),
};

/** The view a game's table opens on, in the table's own axes. */
export function startPose(game: GameName, screen: ScreenSize): OrbitPose {
  return START_POSES[game](screen);
}

/** From here up a screen gets the wide view. */
const WIDE_ASPECT = 1.4;

function arrivalView(screen: ScreenSize): ArrivalView {
  if (isUpright(screen)) {
    return ARRIVAL_VIEWS.upright;
  }
  if (screen.height < SHORT_SCREEN_PX) {
    return ARRIVAL_VIEWS.short;
  }
  return screen.width / screen.height < WIDE_ASPECT
    ? ARRIVAL_VIEWS.narrow
    : ARRIVAL_VIEWS.wide;
}

export function arrivalPose(screen: ScreenSize): OrbitPose {
  const { position, target } = arrivalView(screen);
  return {
    position: new Vector3(position.x, position.y, position.z),
    target: new Vector3(target.x, target.y, target.z),
  };
}
