import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { LOBBY, TABLE_PLACES } from "@/lib/lobby";
import type { Placement } from "@/lib/table";
import { labelPlaces } from "@/lobby/labelPlaces";
import type { Box, LabelledTable } from "@/lobby/labelPlaces";
import { CAMERA_FOV } from "@/scene/common/cameras/TableCamera";

const HEADER_PX = 56;
const BOARD_PX = 72;
const EDGE_PX = 8;
const WIDE_LABEL = { width: 263, height: 78 };
const TALL_LABEL = { width: 130, height: 150 };

const FOUR_TABLES: Readonly<Record<string, Placement>> = {
  ...TABLE_PLACES,
  "blackjack-2": { x: -26, z: 21, rotationY: Math.PI },
  "roulette-2": { x: 26, z: 21, rotationY: 0 },
};

const SCREENS = [
  { screen: "a desktop", width: 1440, height: 900 },
  { screen: "an upright phone", width: 390, height: 844 },
  { screen: "a small phone", width: 320, height: 568 },
  { screen: "a phone on its side", width: 844, height: 390 },
];

/** The labels of a lobby with these tables, from the view you arrive to. */
function labelsOn(
  { width, height }: { width: number; height: number },
  places: Readonly<Record<string, Placement>>,
) {
  const isUpright = width < height;
  const size = isUpright ? TALL_LABEL : WIDE_LABEL;
  const { position, target } = LOBBY.arrival[isUpright ? "phone" : "desktop"];
  const camera = new PerspectiveCamera(CAMERA_FOV, width / height);
  camera.position.set(position.x, position.y, position.z);
  camera.lookAt(target.x, target.y, target.z);
  camera.updateMatrixWorld();
  const seen = ({ x, z }: Placement, y: number) => {
    const point = new Vector3(x, y, z).project(camera);
    return {
      x: ((point.x + 1) / 2) * width,
      y: ((1 - point.y) / 2) * height,
    };
  };
  const tables = Object.entries(places).map(([name, place]): LabelledTable => ({
    name,
    distance: camera.position.distanceTo(new Vector3(place.x, 10, place.z)),
    over: seen(place, 14),
    besideY: seen(place, 10).y,
    ...size,
  }));
  const free: Box = {
    left: EDGE_PX,
    top: HEADER_PX,
    right: width - EDGE_PX,
    bottom: height - BOARD_PX,
  };
  const boxes = labelPlaces(tables, free, isUpright).map(
    ({ name, left, top }) => ({
      name,
      left,
      top,
      right: left + size.width,
      bottom: top + size.height,
    }),
  );
  return { free, boxes };
}

describe.each(SCREENS)("on $screen", (screen) => {
  describe.each([
    { count: "two", places: TABLE_PLACES },
    { count: "four", places: FOUR_TABLES },
  ])("the labels of $count tables", ({ places }) => {
    it("don't touch each other", () => {
      const { boxes } = labelsOn(screen, places);

      const touching = boxes.flatMap((a, index) =>
        boxes
          .slice(index + 1)
          .filter(
            (b) =>
              a.left < b.right &&
              b.left < a.right &&
              a.top < b.bottom &&
              b.top < a.bottom,
          )
          .map((b) => [a.name, b.name]),
      );

      expect(touching).toEqual([]);
    });

    it("stay in the free part of the screen", () => {
      const { boxes, free } = labelsOn(screen, places);

      expect(
        boxes.filter(
          (box) =>
            box.left < free.left ||
            box.right > free.right ||
            box.top < free.top ||
            box.bottom > free.bottom,
        ),
      ).toEqual([]);
    });
  });

  it("each table of two has one", () => {
    const { boxes } = labelsOn(screen, TABLE_PLACES);

    expect(boxes.map(({ name }) => name).toSorted()).toEqual([
      "blackjack-1",
      "roulette-1",
    ]);
  });
});

const FREE: Box = { left: 0, top: 0, right: 1000, bottom: 600 };

function table(over: Partial<LabelledTable>): LabelledTable {
  return {
    name: "near",
    distance: 1,
    over: { x: 500, y: 300 },
    besideY: 300,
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
    false,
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
    true,
  );

  expect(places.map(({ name }) => name)).toEqual(["near"]);
});
