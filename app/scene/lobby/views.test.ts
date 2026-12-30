import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";

import { ROOM } from "@/lib/room";
import type { Placement } from "@/lib/table";
import { LOBBY_MIXES } from "@/lib/testing/lobbyMixes";
import { CAMERA_FOV } from "@/scene/common/cameras/TableCamera";
import { arrivalPose } from "@/scene/lobby/views";

/** Where the menu's strokes and the wordmark are, from the top left corner. The wordmark is narrower without the wide bar. */
const WORDMARK = { left: 11, top: 16, bottom: 32 };
const WORDMARK_RIGHT = { wide: 154, narrow: 140 };
const WIDE_BAR_PX = 856;
const STEP_PX = 2;

const SCREENS = [
  [1920, 1080],
  [1440, 900],
  [1366, 768],
  [1366, 1024],
  [1280, 1024],
  [1024, 768],
  [1080, 810],
  [600, 600],
  [844, 390],
  [390, 844],
  [320, 568],
] as const;

/** The lamps' housings from aceface-assets' `build-room.py`: their feet and tops, and how far they reach either side of the tubes. */
const HOUSING = { foot: 47.2, top: 49.75, reach: 1.4 };
const HEIGHTS = [0, 0.25, 0.5, 0.75, 1].map((share) =>
  MathUtils.lerp(HOUSING.foot, HOUSING.top, share),
);

/** The pale carpet under each table. */
const BAY = { width: 42, depth: 32 };
const FLOOR = 0;

function isOnBay({ x, z }: Vector3, place: Placement): boolean {
  return (
    Math.abs(x - place.x) <= BAY.width / 2 &&
    Math.abs(z - place.z) <= BAY.depth / 2
  );
}

function isOnLamp({ x, z }: Vector3, place: Placement): boolean {
  const { halfWidth, halfDepth } = ROOM.lamp;
  const pastX = Math.abs(x - place.x) - halfWidth;
  const pastZ = Math.abs(z - place.z) - halfDepth;
  return Math.abs(Math.max(pastX, pastZ)) <= HOUSING.reach;
}

/** Whether a pixel looks at one of the lamps or the pale bays, which the wordmark would be lost on. */
function isPaleBehind(
  camera: PerspectiveCamera,
  places: ReadonlyArray<Placement>,
  { x, y }: { readonly x: number; readonly y: number },
): boolean {
  const from = camera.position;
  const ray = new Vector3(x, y, 0.5).unproject(camera).sub(from);
  const at = (height: number) =>
    ray
      .clone()
      .multiplyScalar((height - from.y) / ray.y)
      .add(from);
  return ray.y > 0
    ? HEIGHTS.some((height) =>
        places.some((place) => isOnLamp(at(height), place)),
      )
    : places.some((place) => isOnBay(at(FLOOR), place));
}

const ARRIVALS = LOBBY_MIXES.flatMap(({ mix, places }) =>
  SCREENS.map(([width, height]) => ({ mix, places, width, height })),
);

it.each(ARRIVALS)(
  "no lamp or bay is behind the wordmark at $width by $height with $mix",
  ({ places, width, height }) => {
    const { position, target } = arrivalPose({ width, height }, places);
    const camera = new PerspectiveCamera(CAMERA_FOV, width / height);
    camera.position.copy(position);
    camera.lookAt(target);
    camera.updateMatrixWorld();

    const right = WORDMARK_RIGHT[width < WIDE_BAR_PX ? "narrow" : "wide"];

    const pale = [];
    for (let x = WORDMARK.left; x <= right; x += STEP_PX) {
      for (let y = WORDMARK.top; y <= WORDMARK.bottom; y += STEP_PX) {
        const pixel = { x: (x / width) * 2 - 1, y: 1 - (y / height) * 2 };
        if (isPaleBehind(camera, places, pixel)) {
          pale.push([x, y]);
        }
      }
    }

    expect(pale).toEqual([]);
  },
);
