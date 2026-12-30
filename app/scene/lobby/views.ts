import { Vector3 } from "three";

import { ARRIVAL_VIEWS, FIRST_PLACE } from "@/lib/lobby";
import type { ArrivalView, ArrivalViews } from "@/lib/lobby";
import type { Placement } from "@/lib/table";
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

/** Where TableControls takes over from the glide. Its focal offset moves the camera without turning it. */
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

function viewOn(screen: ScreenSize, views: ArrivalViews): ArrivalView {
  if (isUpright(screen)) {
    return views.upright;
  }
  if (screen.height < SHORT_SCREEN_PX) {
    return views.short;
  }
  return screen.width / screen.height < WIDE_ASPECT ? views.narrow : views.wide;
}

/** Where you see a lobby with these tables from, or a public one until it says which it has. */
export function arrivalPose(
  screen: ScreenSize,
  places: ReadonlyArray<Placement>,
): OrbitPose {
  const hasTwoRows = places.some(({ z }) => z > 0);
  const { position, target } = viewOn(
    screen,
    hasTwoRows ? ARRIVAL_VIEWS.twoRows : ARRIVAL_VIEWS.oneRow,
  );
  const firstX =
    places.length === 0 ? FIRST_PLACE.x : Math.min(...places.map(({ x }) => x));
  return {
    position: new Vector3(firstX + position.x, position.y, position.z),
    target: new Vector3(firstX + target.x, target.y, target.z),
  };
}
