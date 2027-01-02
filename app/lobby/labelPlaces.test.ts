import { PerspectiveCamera } from "three";
import { describe, expect, it } from "vitest";

import { LOBBY_MIXES } from "@/lib/testing/lobbyMixes";
import type { MixTable } from "@/lib/testing/lobbyMixes";
import { labelledTable } from "@/lobby/labelledTable";
import { isCovering, labelPlaces } from "@/lobby/labelPlaces";
import type {
  Box,
  LabelledTable,
  LabelPlace,
  Outline,
} from "@/lobby/labelPlaces";
import { CAMERA_FOV } from "@/scene/common/cameras/TableCamera";
import { arrivalPose } from "@/scene/lobby/views";

import { MAX_LOBBY_TABLES } from "../../apiContract.ts";

const HEADER_PX = 56;
const BOARD_PX = 64;
/** While your credits are at a table. */
const TALL_BOARD_PX = 166;
const EDGE_PX = 8;
const WIDE_LABEL = { width: 265, height: 80 };
const TALL_LABEL = { width: 130, height: 152 };
/** With a number after the game. */
const TALL_NUMBERED_LABEL = { width: 145, height: 152 };

/** How many labels there's room for at once with three tables and with four. Fewer all have one. */
const SCREENS = [
  { screen: "a desktop", width: 1440, height: 900, three: 3, four: 4 },
  { screen: "a short desktop", width: 1366, height: 650, three: 3, four: 4 },
  { screen: "a 4:3 window", width: 1024, height: 768, three: 3, four: 4 },
  { screen: "a squarish window", width: 1040, height: 1000, three: 3, four: 4 },
  { screen: "an upright phone", width: 390, height: 844, three: 2, four: 2 },
  { screen: "a small phone", width: 320, height: 568, three: 2, four: 2 },
  { screen: "a phone on its side", width: 844, height: 390, three: 2, four: 2 },
];

const ARRIVALS = LOBBY_MIXES.flatMap(({ mix, tables }) =>
  SCREENS.map(({ three, four, ...screen }) => ({
    ...screen,
    mix,
    tables,
    room: tables.length === MAX_LOBBY_TABLES ? four : three,
  })),
);

function isOverlapping(a: Box, b: Box): boolean {
  return (
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  );
}

/** The labels of a lobby with these tables, from the view you arrive to. */
function labelsOn(
  { width, height }: { readonly width: number; readonly height: number },
  tables: ReadonlyArray<MixTable>,
  boardPx = BOARD_PX,
) {
  const sizeOf = (name: string) => {
    if (width >= height) {
      return WIDE_LABEL;
    }
    return name.endsWith("-1") ? TALL_LABEL : TALL_NUMBERED_LABEL;
  };
  const { position, target } = arrivalPose(
    { width, height },
    tables.map(({ place }) => place),
  );
  const camera = new PerspectiveCamera(CAMERA_FOV, width / height);
  camera.position.copy(position);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const labelled = tables.map((table) =>
    labelledTable(table, sizeOf(table.name), {
      camera,
      size: { width, height },
    }),
  );
  const free: Box = {
    left: EDGE_PX,
    top: HEADER_PX,
    right: width - EDGE_PX,
    bottom: height - boardPx - EDGE_PX,
  };
  const labels = labelPlaces(labelled, free).map((place) => ({
    ...place,
    right: place.left + sizeOf(place.name).width,
    bottom: place.top + sizeOf(place.name).height,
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
    (a, b) => Math.abs(a.feltY - y) - Math.abs(b.feltY - y),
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

  it("no label covers a table or its stools", () => {
    const { labels, labelled } = labelsOn(arrival, tables);

    expect(
      labels.filter((label) =>
        labelled.some(({ outlines }) =>
          outlines.some((outline) => isCovering(label, outline)),
        ),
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

const PUBLIC_TABLES: ReadonlyArray<MixTable> = [
  {
    name: "blackjack-1",
    game: "blackjack",
    place: { x: 26, z: -21, rotationY: 0 },
  },
  {
    name: "roulette-1",
    game: "roulette",
    place: { x: -26, z: -21, rotationY: Math.PI },
  },
];

const PUBLIC_SCREENS = [
  ...SCREENS.map(({ width, height }) => ({ width, height, board: BOARD_PX })),
  { width: 1280, height: 600, board: BOARD_PX },
  { width: 1366, height: 640, board: BOARD_PX },
  { width: 320, height: 568, board: TALL_BOARD_PX },
  { width: 360, height: 640, board: TALL_BOARD_PX },
  { width: 375, height: 667, board: TALL_BOARD_PX },
  { width: 390, height: 844, board: TALL_BOARD_PX },
];

it.each(PUBLIC_SCREENS)(
  "both tables of a public lobby have one at $width by $height over a $board pixel board",
  ({ width, height, board }) => {
    const { labels } = labelsOn({ width, height }, PUBLIC_TABLES, board);

    expect(labels.map(({ name }) => name).toSorted()).toEqual([
      "blackjack-1",
      "roulette-1",
    ]);
  },
);

const FREE: Box = { left: 0, top: 0, right: 1000, bottom: 600 };

const UPRIGHT: Box = { left: 0, top: 0, right: 640, bottom: 800 };

function cornersOf({ left, top, right, bottom }: Box): Outline {
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
}

function table(over: Partial<LabelledTable>): LabelledTable {
  const top = over.top ?? { left: 450, top: 320, right: 550, bottom: 350 };
  return {
    name: "near",
    distance: 1,
    over: { x: 500, y: 300 },
    feltY: 335,
    middleY: 350,
    top,
    outlines: [cornersOf(top)],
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

const BEHIND = {
  name: "far",
  distance: 9,
  over: { x: 500, y: 200 },
  feltY: 240,
  top: { left: 460, top: 230, right: 540, bottom: 250 },
};

it("puts a label beside its table when it would cover the one behind", () => {
  const places = labelPlaces([table({}), table(BEHIND)], FREE);

  expect(places.map(({ name, notchSide }) => [name, notchSide])).toEqual([
    ["near", "left"],
    ["far", "bottom"],
  ]);
});

it("puts a label beside its table level with the middle of it", () => {
  const [near] = labelPlaces([table({}), table(BEHIND)], FREE);

  expect((near?.top ?? 0) + (near?.notch ?? 0)).toBe(350);
});

it("puts a label beside its table when it would cover a stool", () => {
  const stool = { left: 420, top: 230, right: 440, bottom: 290 };

  const places = labelPlaces(
    [
      table({}),
      table({
        name: "far",
        distance: 9,
        over: { x: 300, y: 100 },
        top: { left: 250, top: 120, right: 350, bottom: 140 },
        outlines: [cornersOf(stool)],
      }),
    ],
    FREE,
  );

  expect(places.map(({ name, notchSide }) => [name, notchSide])).toEqual([
    ["near", "left"],
    ["far", "bottom"],
  ]);
});

it("leaves out a label that would cover a table wherever it went", () => {
  const places = labelPlaces([table({}), table(BEHIND)], {
    ...FREE,
    right: 740,
  });

  expect(places.map(({ name }) => name)).toEqual(["far"]);
});

it("puts labels in a column on an upright screen when more fit there", () => {
  const places = labelPlaces(
    [
      table({
        over: { x: 200, y: 400 },
        feltY: 440,
        top: { left: 100, top: 420, right: 300, bottom: 460 },
      }),
      table({
        name: "far",
        distance: 9,
        over: { x: 200, y: 310 },
        feltY: 340,
        top: { left: 130, top: 330, right: 270, bottom: 350 },
      }),
    ],
    UPRIGHT,
  );

  expect(places.map(({ name, left }) => [name, left])).toEqual([
    ["near", 440],
    ["far", 440],
  ]);
});
