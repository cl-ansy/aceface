import { expect, it } from "vitest";

import { ARRIVAL_VIEWS, LOBBY_LOOK } from "@/lib/lobby";
import { FOCAL_OFFSET_Y, MAX_DISTANCE } from "@/scene/common/cameras/orbit";
import { MORE_LOBBY_TABLES } from "@/scene/dev/lobby/lobbyTables";
import { MAX_DISTANCE as ROULETTE_MAX_DISTANCE } from "@/scene/roulette/camera/views";

const FARTHEST_ZOOM =
  Math.max(MAX_DISTANCE, ROULETTE_MAX_DISTANCE) + FOCAL_OFFSET_Y;

/** Everywhere a camera can stand: within reach of each of these, at any turn. */
const STANDS = [
  ...Object.values(ARRIVAL_VIEWS).map(({ position }) => ({
    ...position,
    reach: 0,
  })),
  ...MORE_LOBBY_TABLES.map(({ place }) => ({
    ...place,
    y: 0,
    reach: FARTHEST_ZOOM,
  })),
];

it("every camera stays inside the walls", () => {
  const { hall } = LOBBY_LOOK;

  expect(
    STANDS.filter(
      ({ x, z, reach }) =>
        Math.abs(x - hall.x) + reach >= hall.length / 2 ||
        Math.abs(z - hall.z) + reach >= hall.width / 2,
    ),
  ).toEqual([]);
});

it("every camera stays under the ceiling", () => {
  const { hall } = LOBBY_LOOK;

  expect(STANDS.filter(({ y, reach }) => y + reach >= hall.height)).toEqual([]);
});

it("no two bays overlap", () => {
  const { bay } = LOBBY_LOOK;

  const overlapping = MORE_LOBBY_TABLES.flatMap((a, index) =>
    MORE_LOBBY_TABLES.slice(index + 1)
      .filter(
        (b) =>
          Math.abs(a.place.x - b.place.x) < bay.width &&
          Math.abs(a.place.z - b.place.z) < bay.depth,
      )
      .map((b) => [a.name, b.name]),
  );

  expect(overlapping).toEqual([]);
});
