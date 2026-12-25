import { PerspectiveCamera } from "three";
import { describe, expect, it } from "vitest";

import {
  badgePlacement,
  cameraView,
} from "@/scene/blackjack/badges/badgePlacement";
import { createPins } from "@/scene/blackjack/badges/usePinned";

const SIZE = { width: 1000, height: 500 };
const CENTRE = { x: 0, y: 0, z: 0 };
const RIGHT = { x: 1, y: 0, z: 0 };
const PLATE_WIDTH = 100;

function plate() {
  return {
    offsetWidth: PLATE_WIDTH,
    offsetHeight: 20,
    style: { transform: "", visibility: "" },
  };
}

function setUp() {
  const camera = new PerspectiveCamera(50, SIZE.width / SIZE.height, 0.5, 100);
  camera.position.set(0, 0, 5);
  const seen = { camera, size: { ...SIZE, top: 0, left: 0 } };
  return { camera, seen, pins: createPins(() => seen) };
}

/** How far across the canvas a plate's centre is, to the pixel. */
function across({ style }: ReturnType<typeof plate>): number {
  return Math.round(
    Number(/^translate\((-?[\d.]+)px/.exec(style.transform)?.[1]),
  );
}

describe("createPins", () => {
  it("places an element as it's pinned", () => {
    const { pins } = setUp();
    const element = plate();

    pins.pin(element, { anchor: CENTRE });

    expect(element.style.transform).toBe(
      "translate(500px, 250px) translate(-50%, -50%) scale(1)",
    );
  });

  it("moves an element once the camera has", () => {
    const { camera, seen, pins } = setUp();
    const element = plate();
    pins.pin(element, { anchor: RIGHT });

    camera.position.x = RIGHT.x;
    pins.placeAll(seen);

    expect(across(element)).toBe(500);
  });

  it("keeps an element at the last anchor it was pinned to", () => {
    const { seen, pins } = setUp();
    const element = plate();
    pins.pin(element, { anchor: RIGHT });

    pins.pin(element, { anchor: CENTRE });
    pins.placeAll(seen);

    expect(across(element)).toBe(500);
  });

  it("leaves an unpinned element alone", () => {
    const { camera, seen, pins } = setUp();
    const element = plate();
    pins.pin(element, { anchor: CENTRE });

    pins.unpin(element);
    camera.position.x = RIGHT.x;
    pins.placeAll(seen);

    expect(across(element)).toBe(500);
  });

  it("hides an element behind the camera", () => {
    const { pins } = setUp();
    const element = plate();

    pins.pin(element, { anchor: { x: 0, y: 0, z: 10 } });

    expect(element.style.visibility).toBe("hidden");
  });

  it("shows a hidden element once it's in front of the camera", () => {
    const { camera, seen, pins } = setUp();
    const element = plate();
    pins.pin(element, { anchor: { x: 0, y: 0, z: 10 } });

    camera.position.z = 15;
    pins.placeAll(seen);

    expect(element.style.visibility).toBe("");
  });

  it("stops every held name at the same cards", () => {
    const { camera, seen, pins } = setUp();
    const CARDS_LEFT = 70;
    const unit = badgePlacement(RIGHT, cameraView(camera, SIZE));
    const pixels = (unit?.x ?? 0) - SIZE.width / 2;
    const at = (x: number) => ({
      x: (x - SIZE.width / 2) / pixels,
      y: 0,
      z: 0,
    });
    const hold = {
      isYours: false,
      box: at(200),
      obstacles: { cardAreas: [[at(CARDS_LEFT), at(170)]], tags: [] },
    };
    const names = [plate(), plate()];
    for (const [index, name] of names.entries()) {
      pins.pin(name, { anchor: at(-60 - index), hold });
    }

    pins.placeAll(seen);

    const stop = CARDS_LEFT - PLATE_WIDTH / 2;
    expect(names.map(across)).toEqual([stop, stop]);
  });
});
