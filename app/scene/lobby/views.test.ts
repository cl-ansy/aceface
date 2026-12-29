import { PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";

import { LOBBY_LOOK } from "@/lib/lobby";
import { LOBBY_MIXES } from "@/lib/testing/lobbyMixes";
import { CAMERA_FOV } from "@/scene/common/cameras/TableCamera";
import { arrivalPose } from "@/scene/lobby/views";

/** Where the wordmark is, from the top left corner. It's narrower without the wide bar. */
const WORDMARK = { left: 16, top: 16, bottom: 32 };
const WORDMARK_RIGHT = { wide: 126, narrow: 112 };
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

/** What the hall has behind a pixel. */
function behind(camera: PerspectiveCamera, x: number, y: number): string {
  const { hall, lines } = LOBBY_LOOK;
  const from = camera.position;
  const ray = new Vector3(x, y, 0.5).unproject(camera).sub(from);
  if (ray.y <= 0) {
    return "wall";
  }
  const at = ray.multiplyScalar((hall.height - from.y) / ray.y).add(from);
  if (
    Math.abs(at.x - hall.x) > hall.length / 2 ||
    Math.abs(at.z - hall.z) > hall.width / 2
  ) {
    return "wall";
  }
  const apart = hall.width / lines.count;
  const across = at.z - hall.z + hall.width / 2;
  const fromLine = Math.abs((across % apart) - apart / 2);
  return fromLine <= lines.width / 2 ? "line of light" : "ceiling";
}

const ARRIVALS = LOBBY_MIXES.flatMap(({ mix, places }) =>
  SCREENS.map(([width, height]) => ({ mix, places, width, height })),
);

it.each(ARRIVALS)(
  "only dark ceiling is behind the wordmark at $width by $height with $mix",
  ({ places, width, height }) => {
    const { position, target } = arrivalPose({ width, height }, places);
    const camera = new PerspectiveCamera(CAMERA_FOV, width / height);
    camera.position.copy(position);
    camera.lookAt(target);
    camera.updateMatrixWorld();

    const right = WORDMARK_RIGHT[width < WIDE_BAR_PX ? "narrow" : "wide"];

    const found = new Set<string>();
    for (let x = WORDMARK.left; x <= right; x += STEP_PX) {
      for (let y = WORDMARK.top; y <= WORDMARK.bottom; y += STEP_PX) {
        found.add(behind(camera, (x / width) * 2 - 1, 1 - (y / height) * 2));
      }
    }

    expect([...found]).toEqual(["ceiling"]);
  },
);
