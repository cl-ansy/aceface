import { expect, it } from "vitest";

import type { Placement } from "@/lib/table";
import { LOBBY_MIXES } from "@/lib/testing/lobbyMixes";
import { arrivalPose } from "@/scene/lobby/views";

/** As they're modelled in aceface-assets' `room.py`: a bay round each table, and the walkway between two. */
const BAY = { width: 42, depth: 32 };
const WALKWAY_WIDTH = 10;

function isBeside(a: Placement, b: Placement): boolean {
  const x = Math.abs(a.x - b.x);
  const z = Math.abs(a.z - b.z);
  return (
    (z === 0 && x === BAY.width + WALKWAY_WIDTH) ||
    (x === 0 && z === BAY.depth + WALKWAY_WIDTH)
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

it.each(LOBBY_MIXES)("no two bays overlap with $mix", ({ tables }) => {
  const overlapping = tables.flatMap((a, index) =>
    tables
      .slice(index + 1)
      .filter(
        (b) =>
          Math.abs(a.place.x - b.place.x) < BAY.width &&
          Math.abs(a.place.z - b.place.z) < BAY.depth,
      )
      .map((b) => [a.name, b.name]),
  );

  expect(overlapping).toEqual([]);
});

it.each(LOBBY_MIXES)("every bay is beside another with $mix", ({ places }) => {
  expect(joined(places)).toHaveLength(places.length);
});

const PUBLIC_VIEWS = [
  { width: 1440, height: 900, at: [-49.3, 35.9, 33.8], to: [-16.3, 4, -13.4] },
  { width: 1024, height: 768, at: [-54.5, 38.6, 31.6], to: [-17.1, 4, -13.7] },
  { width: 844, height: 390, at: [-10, 24, 44], to: [-2, 17.5, -23] },
  { width: 390, height: 844, at: [-98, 30, -24], to: [-5, 20, -12.7] },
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
