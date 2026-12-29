import { expect, it } from "vitest";

import { LOBBY_LOOK } from "@/lib/lobby";
import type { Placement } from "@/lib/table";
import { LOBBY_MIXES } from "@/lib/testing/lobbyMixes";
import { FOCAL_OFFSET_Y, MAX_DISTANCE } from "@/scene/common/cameras/orbit";
import { arrivalPose } from "@/scene/lobby/views";
import { MAX_DISTANCE as ROULETTE_MAX_DISTANCE } from "@/scene/roulette/camera/views";

const FARTHEST_ZOOM =
  Math.max(MAX_DISTANCE, ROULETTE_MAX_DISTANCE) + FOCAL_OFFSET_Y;

/** One for each of a set of arrival views. */
const SCREENS = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 844, height: 390 },
  { width: 390, height: 844 },
];

/** Everywhere a camera can stand: within reach of each of these, at any turn. */
const STANDS = LOBBY_MIXES.flatMap(({ places }) => [
  ...SCREENS.map((screen) => {
    const { x, y, z } = arrivalPose(screen, places).position;
    return { x, y, z, reach: 0 };
  }),
  ...places.map(({ x, z }) => ({ x, y: 0, z, reach: FARTHEST_ZOOM })),
]);

function isBeside(a: Placement, b: Placement): boolean {
  const { bay, walkway } = LOBBY_LOOK;
  const x = Math.abs(a.x - b.x);
  const z = Math.abs(a.z - b.z);
  return (
    (z === 0 && x === bay.width + walkway.width) ||
    (x === 0 && z === bay.depth + walkway.width)
  );
}

/** Those you can get to from the first by going from one to the next beside it. */
function joined(places: ReadonlyArray<Placement>): ReadonlyArray<Placement> {
  const reached = places.slice(0, 1);
  for (const place of reached) {
    reached.push(
      ...places.filter((it) => !reached.includes(it) && isBeside(place, it)),
    );
  }
  return reached;
}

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

it.each(LOBBY_MIXES)("no two bays overlap with $mix", ({ tables }) => {
  const { bay } = LOBBY_LOOK;

  const overlapping = tables.flatMap((a, index) =>
    tables
      .slice(index + 1)
      .filter(
        (b) =>
          Math.abs(a.place.x - b.place.x) < bay.width &&
          Math.abs(a.place.z - b.place.z) < bay.depth,
      )
      .map((b) => [a.name, b.name]),
  );

  expect(overlapping).toEqual([]);
});

it.each(LOBBY_MIXES)("every bay is beside another with $mix", ({ places }) => {
  expect(joined(places)).toHaveLength(places.length);
});

const PUBLIC_VIEWS = [
  { width: 1440, height: 900, at: [-62, 28, 36], to: [-4, 17, -23] },
  { width: 1024, height: 768, at: [-62, 28, 36], to: [-4, 13.5, -23] },
  { width: 844, height: 390, at: [-10, 24, 40], to: [-4, 15, -23] },
  { width: 390, height: 844, at: [-98, 34, -24], to: [-5, 20, -12.7] },
];

it.each(PUBLIC_VIEWS)(
  "a public lobby keeps its view at $width by $height",
  ({ width, height, at, to }) => {
    const { position, target } = arrivalPose({ width, height }, [
      { x: 26, z: -21, rotationY: 0 },
      { x: -26, z: -21, rotationY: Math.PI },
    ]);

    expect([position.toArray(), target.toArray()]).toEqual([at, to]);
  },
);
