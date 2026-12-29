import { expect, it } from "vitest";

import { ARRIVAL_VIEWS, LOBBY_LOOKS } from "@/lib/lobby";
import { FOCAL_OFFSET_Y, MAX_DISTANCE } from "@/scene/common/cameras/orbit";
import { MORE_LOBBY_TABLES } from "@/scene/dev/lobby/lobbyTables";
import { MAX_DISTANCE as ROULETTE_MAX_DISTANCE } from "@/scene/roulette/camera/views";

const FARTHEST_ZOOM =
  Math.max(MAX_DISTANCE, ROULETTE_MAX_DISTANCE) + FOCAL_OFFSET_Y;

const LOOKS = Object.entries(LOBBY_LOOKS).map(([name, look]) => ({
  name,
  look,
}));

it.each(LOOKS)(
  "every camera stays inside the walls with $name",
  ({ look: { hall } }) => {
    const stands = [
      ...Object.values(ARRIVAL_VIEWS).map(({ position }) => ({
        ...position,
        reach: 0,
      })),
      ...MORE_LOBBY_TABLES.map(({ place }) => ({
        ...place,
        reach: FARTHEST_ZOOM,
      })),
    ];

    expect(
      stands.filter(
        ({ x, z, reach }) =>
          Math.abs(x - hall.x) + reach >= hall.length / 2 ||
          Math.abs(z - hall.z) + reach >= hall.width / 2,
      ),
    ).toEqual([]);
  },
);

it.each(LOOKS)("no two bays overlap with $name", ({ look: { bay } }) => {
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
