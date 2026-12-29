import { PerspectiveCamera } from "three";
import { describe, expect, it } from "vitest";

import { LOBBY_MIXES } from "@/lib/testing/lobbyMixes";
import type { PlacedName } from "@/lib/testing/lobbyMixes";
import { labelledTable } from "@/lobby/labelledTable";
import { labelPlaces } from "@/lobby/labelPlaces";
import type { Box, LabelledTable, LabelPlace } from "@/lobby/labelPlaces";
import { CAMERA_FOV } from "@/scene/common/cameras/TableCamera";
import { arrivalPose } from "@/scene/lobby/views";

const HEADER_PX = 56;
const BOARD_PX = 72;
const EDGE_PX = 8;
const WIDE_LABEL = { width: 265, height: 80 };
const TALL_LABEL = { width: 132, height: 152 };

/** How many labels there's room for at once. */
const SCREENS = [
  { screen: "a desktop", width: 1440, height: 900, room: 4 },
  { screen: "a 4:3 window", width: 1024, height: 768, room: 4 },
  { screen: "an upright phone", width: 390, height: 844, room: 2 },
  { screen: "a small phone", width: 320, height: 568, room: 1 },
  { screen: "a phone on its side", width: 844, height: 390, room: 2 },
];

const ARRIVALS = LOBBY_MIXES.flatMap(({ mix, tables }) =>
  SCREENS.map((screen) => ({ ...screen, mix, tables })),
);

function isOverlapping(a: Box, b: Box): boolean {
  return (
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  );
}

/** The labels of a lobby with these tables, from the view you arrive to. */
function labelsOn(
  { width, height }: { readonly width: number; readonly height: number },
  tables: ReadonlyArray<PlacedName>,
) {
  const size = width < height ? TALL_LABEL : WIDE_LABEL;
  const { position, target } = arrivalPose(
    { width, height },
    tables.map(({ place }) => place),
  );
  const camera = new PerspectiveCamera(CAMERA_FOV, width / height);
  camera.position.copy(position);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const labelled = tables.map(({ name, place }) =>
    labelledTable(name, place, size, { camera, size: { width, height } }),
  );
  const free: Box = {
    left: EDGE_PX,
    top: HEADER_PX,
    right: width - EDGE_PX,
    bottom: height - BOARD_PX,
  };
  const labels = labelPlaces(labelled, free).map((place) => ({
    ...place,
    right: place.left + size.width,
    bottom: place.top + size.height,
  }));
  return { free, labels, labelled };
}

/** The table a label's notch comes to first, going straight on from it. */
function pointedAt(
  { left, top, bottom, notch, notchSide }: Box & LabelPlace,
  tables: ReadonlyArray<LabelledTable>,
): string | undefined {
  if (notchSide === "bottom") {
    const x = left + notch;
    return tables
      .filter((it) => it.top.left < x && x < it.top.right)
      .filter((it) => it.top.top >= bottom)
      .toSorted((a, b) => a.top.top - b.top.top)[0]?.name;
  }
  // It can be a little over or under its own table's top.
  const y = top + notch;
  return tables.toSorted(
    (a, b) => Math.abs(a.besideY - y) - Math.abs(b.besideY - y),
  )[0]?.name;
}

describe.each(ARRIVALS)("on $screen with $mix", (arrival) => {
  const { tables, room } = arrival;

  it("no labels touch", () => {
    const { labels } = labelsOn(arrival, tables);

    const touching = labels.flatMap((a, index) =>
      labels
        .slice(index + 1)
        .filter((b) => isOverlapping(a, b))
        .map((b) => [a.name, b.name]),
    );

    expect(touching).toEqual([]);
  });

  it("every label is in the free part of the screen", () => {
    const { labels, free } = labelsOn(arrival, tables);

    expect(
      labels.filter(
        (label) =>
          label.left < free.left ||
          label.right > free.right ||
          label.top < free.top ||
          label.bottom > free.bottom,
      ),
    ).toEqual([]);
  });

  it("no label covers a table", () => {
    const { labels, labelled } = labelsOn(arrival, tables);

    expect(
      labels.filter((label) =>
        labelled.some(({ top }) => isOverlapping(label, top)),
      ),
    ).toEqual([]);
  });

  it("every label points at its own table", () => {
    const { labels, labelled } = labelsOn(arrival, tables);

    expect(labels.map((label) => pointedAt(label, labelled))).toEqual(
      labels.map(({ name }) => name),
    );
  });

  it("as many tables have one as there's room for", () => {
    const { labels } = labelsOn(arrival, tables);

    expect(labels.length).toBeGreaterThanOrEqual(Math.min(tables.length, room));
  });
});

it.each(SCREENS)(
  "both tables of a public lobby have one on $screen",
  (screen) => {
    const { labels } = labelsOn(screen, [
      { name: "blackjack-1", place: { x: 26, z: -21, rotationY: 0 } },
      { name: "roulette-1", place: { x: -26, z: -21, rotationY: Math.PI } },
    ]);

    expect(labels.map(({ name }) => name).toSorted()).toEqual([
      "blackjack-1",
      "roulette-1",
    ]);
  },
);

const FREE: Box = { left: 0, top: 0, right: 1000, bottom: 600 };

function table(over: Partial<LabelledTable>): LabelledTable {
  return {
    name: "near",
    distance: 1,
    over: { x: 500, y: 300 },
    besideY: 300,
    top: { left: 450, top: 320, right: 550, bottom: 350 },
    width: 200,
    height: 80,
    ...over,
  };
}

it("moves the farther of two that would touch", () => {
  const places = labelPlaces(
    [
      table({ name: "far", distance: 9, over: { x: 520, y: 290 } }),
      table({ name: "near" }),
    ],
    FREE,
  );

  expect(places.map(({ name, top }) => [name, top])).toEqual([
    ["near", 220],
    ["far", 132],
  ]);
});

it("leaves out a label with no room", () => {
  const places = labelPlaces(
    [table({ name: "near" }), table({ name: "far", distance: 9 })],
    { ...FREE, top: 200, bottom: 340 },
  );

  expect(places.map(({ name }) => name)).toEqual(["near"]);
});

it("leaves out a label that would cover another table", () => {
  const places = labelPlaces(
    [
      table({ name: "near" }),
      table({
        name: "far",
        distance: 9,
        over: { x: 500, y: 200 },
        besideY: 230,
        top: { left: 460, top: 230, right: 540, bottom: 250 },
      }),
    ],
    { ...FREE, right: 640 },
  );

  expect(places.map(({ name }) => name)).toEqual(["far"]);
});

it("puts labels beside the tables when more fit there", () => {
  const places = labelPlaces(
    [
      table({ name: "near", over: { x: 300, y: 300 }, besideY: 320 }),
      table({
        name: "far",
        distance: 9,
        over: { x: 500, y: 150 },
        besideY: 180,
        top: { left: 450, top: 170, right: 550, bottom: 190 },
      }),
    ],
    { ...FREE, top: 100 },
  );

  expect(places.map(({ name, notchSide }) => [name, notchSide])).toEqual([
    ["near", "left"],
    ["far", "left"],
  ]);
});
