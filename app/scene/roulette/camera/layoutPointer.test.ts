// @vitest-environment happy-dom
import { PerspectiveCamera, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Spot } from "@aceface/engine/roulette";
import { SPOTS } from "@aceface/engine/roulette";

import {
  createSpotFinder,
  listenToLayout,
} from "@/scene/roulette/camera/layoutPointer";
import { viewOf, viewPose } from "@/scene/roulette/camera/views";
import { CAMERA_FOV } from "@/scene/common/cameras/TableCamera";
import { spotPoint } from "@/lib/rouletteSpots";
import { ROULETTE_TABLE } from "@/lib/rouletteTable";

/** Stand-in for the layout: each spot is a stretch of the screen from left to right. */
const SPOT_PX = 10;
const PRINT_END_PX = SPOTS.length * SPOT_PX;
const MIDDLE_PX = SPOT_PX / 2;
const LEFT = 1;

const spotUnder = ({ clientX }: { readonly clientX: number }): Spot | null =>
  SPOTS[Math.floor(clientX / SPOT_PX)] ?? null;
const at = (index: number) => index * SPOT_PX + MIDDLE_PX;

type Kind = "touch" | "mouse" | "pen";

function layout({ isOpen = true } = {}) {
  const element = document.createElement("div");
  const aimed: Array<string | null> = [];
  const placed: Array<string> = [];
  const holdCamera = vi.fn();
  const stillCamera = vi.fn();
  const pressCamera = vi.fn();
  let shiftPx = 0;
  const { cameraMoved, stop } = listenToLayout(element, {
    spotUnder: ({ clientX }) => spotUnder({ clientX: clientX + shiftPx }),
    isBettingOpen: () => isOpen,
    aim: (spot) => aimed.push(spot?.id ?? null),
    place: (spot) => placed.push(spot.id),
    holdCamera,
    stillCamera,
    pressCamera,
  });
  function fire(
    type: string,
    pointerType: Kind,
    clientX: number,
    { pointerId = 1, buttons = LEFT } = {},
  ) {
    element.dispatchEvent(
      new PointerEvent(type, { pointerType, pointerId, clientX, buttons }),
    );
  }
  return {
    aimed,
    placed,
    holdCamera,
    stillCamera,
    pressCamera,
    stop,
    /** The camera moves by this many spots, and the scene says so when it draws. */
    slideCamera(spots: number) {
      shiftPx += spots * SPOT_PX;
    },
    cameraMoved,
    down: (kind: Kind, x: number, pointerId?: number) =>
      fire("pointerdown", kind, x, { pointerId }),
    move: (kind: Kind, x: number, buttons?: number) =>
      fire("pointermove", kind, x, { buttons }),
    up: (kind: Kind, x: number, pointerId?: number) =>
      fire("pointerup", kind, x, { pointerId, buttons: 0 }),
    cancel: () => fire("pointercancel", "touch", 0),
    leave: () => fire("pointerleave", "mouse", 0, { buttons: 0 }),
  };
}

const id = (index: number) => SPOTS[index]?.id;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the camera's controls", () => {
  it.each(["mouse", "pen"] as const)("hear of a %s's press", (kind) => {
    const { pressCamera, down } = layout();
    down(kind, at(3));

    expect(pressCamera).toHaveBeenCalledOnce();
  });

  it("hear of a finger off the print", () => {
    const { pressCamera, down } = layout();
    down("touch", PRINT_END_PX + 1);

    expect(pressCamera).toHaveBeenCalledOnce();
  });

  it("don't hear of a finger that aims", () => {
    const { pressCamera, down } = layout();
    down("touch", at(3));

    expect(pressCamera).not.toHaveBeenCalled();
  });
});

describe("a finger", () => {
  it("lights the spot it comes down on", () => {
    const { aimed, down } = layout();
    down("touch", at(3));

    expect(aimed).toEqual([id(3)]);
  });

  it("places nothing before it lifts", () => {
    const { placed, down } = layout();
    down("touch", at(3));

    expect(placed).toEqual([]);
  });

  it("places a chip as it lifts", () => {
    const { placed, down, up } = layout();
    down("touch", at(3));
    up("touch", at(3));

    expect(placed).toEqual([id(3)]);
  });

  it("changes the spot by sliding", () => {
    const { aimed, placed, down, move, up } = layout();
    down("touch", at(3));
    move("touch", at(4));
    up("touch", at(4));

    expect([aimed, placed]).toEqual([[id(3), id(4), null], [id(4)]]);
  });

  it("calls it off by sliding off the print", () => {
    const { placed, down, move, up } = layout();
    down("touch", at(3));
    move("touch", PRINT_END_PX + 1);
    up("touch", PRINT_END_PX + 1);

    expect(placed).toEqual([]);
  });

  it("calls it off when a second one comes down", () => {
    const { aimed, placed, down, up } = layout();
    down("touch", at(3), 1);
    down("touch", at(9), 2);
    up("touch", at(3), 1);
    up("touch", at(9), 2);

    expect([aimed, placed]).toEqual([[id(3), null], []]);
  });

  it("calls it off when the browser takes it", () => {
    const { aimed, placed, down, cancel } = layout();
    down("touch", at(3));
    cancel();

    expect([aimed.at(-1), placed]).toEqual([null, []]);
  });

  it("holds the camera from its press until every finger is up", () => {
    const { holdCamera, down, up } = layout();
    down("touch", at(3), 1);
    down("touch", at(9), 2);
    up("touch", at(3), 1);
    expect(holdCamera.mock.calls).toEqual([[true]]);
    up("touch", at(9), 2);

    expect(holdCamera.mock.calls).toEqual([[true], [false]]);
  });

  it.each([
    { where: "off the print", x: PRINT_END_PX + 1, isOpen: true },
    { where: "on the print with betting closed", x: at(3), isOpen: false },
  ])("turns the table from $where", ({ x, isOpen }) => {
    const { holdCamera, placed, down, up } = layout({ isOpen });
    down("touch", x);
    up("touch", at(3));

    expect([holdCamera.mock.calls, placed]).toEqual([[], []]);
  });
});

describe("a mouse", () => {
  it("lights the spot it's over", () => {
    const { aimed, move } = layout();
    move("mouse", at(3), 0);

    expect(aimed).toEqual([id(3)]);
  });

  it("places a chip on a click", () => {
    const { placed, down, up } = layout();
    down("mouse", at(3));
    up("mouse", at(3));

    expect(placed).toEqual([id(3)]);
  });

  it("clicks through a shake of the hand", () => {
    const { placed, down, move, up } = layout();
    down("mouse", at(3));
    move("mouse", at(3) + 4);
    up("mouse", at(3) + 4);

    expect(placed).toEqual([id(3)]);
  });

  it("places nothing on a drag, even back to where it began", () => {
    const { aimed, placed, down, move, up } = layout();
    down("mouse", at(3));
    move("mouse", at(7));
    move("mouse", at(3));
    up("mouse", at(3));

    expect([aimed, placed]).toEqual([[id(3), null, null, id(3)], []]);
  });

  it("puts the light out as it leaves", () => {
    const { aimed, move, leave } = layout();
    move("mouse", at(3), 0);
    leave();

    expect(aimed.at(-1)).toBeNull();
  });
});

describe("a pen", () => {
  it("lights the spot it hovers over", () => {
    const { aimed, move } = layout();
    move("pen", at(3), 0);

    expect(aimed).toEqual([id(3)]);
  });

  it("places nothing on a drag, which turns the table", () => {
    const { placed, down, move, up } = layout();
    down("pen", at(3));
    move("pen", at(7));
    up("pen", at(7));

    expect(placed).toEqual([]);
  });
});

describe.each(["touch", "mouse", "pen"] as const)(
  "a camera that moves under a %s",
  (kind) => {
    it("has the spot now under it lit", () => {
      const { aimed, down, slideCamera, cameraMoved } = layout();
      down(kind, at(3));
      slideCamera(2);
      cameraMoved();

      expect(aimed).toEqual([id(3), id(5)]);
    });

    it("leaves the chip on the spot that was lit", () => {
      const { placed, down, slideCamera, up } = layout();
      down(kind, at(3));
      slideCamera(2);
      up(kind, at(3));

      expect(placed).toEqual([id(3)]);
    });
  },
);

it("lights nothing for a camera that moves with no pointer over it", () => {
  const { aimed, move, leave, slideCamera, cameraMoved } = layout();
  move("mouse", at(3), 0);
  leave();
  slideCamera(2);
  cameraMoved();

  expect(aimed).toEqual([id(3), null]);
});

it("keeps the camera still while a finger aims", () => {
  const { stillCamera, down, up } = layout();
  down("touch", at(3));
  up("touch", at(3));

  expect(stillCamera.mock.calls).toEqual([[true], [false]]);
});

it("hears nothing once it's stopped", () => {
  const { placed, stop, down, up } = layout();
  stop();
  down("touch", at(3));
  up("touch", at(3));

  expect(placed).toEqual([]);
});

describe.each([
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
  { width: 320, height: 568 },
  { width: 844, height: 390 },
])("on a $width by $height screen", ({ width, height }) => {
  it("finds every spot where it's printed", () => {
    const element = document.createElement("div");
    vi.spyOn(element, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, width, height),
    );
    const camera = new PerspectiveCamera(CAMERA_FOV, width / height);
    const { position, target } = viewPose(viewOf(false, { width, height }));
    camera.position.copy(position);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const spotFrom = createSpotFinder(camera, element);

    const found = SPOTS.map((spot) => {
      const { x, z } = spotPoint(spot.id);
      const point = new Vector3(x, ROULETTE_TABLE.felt.y, z).project(camera);
      return spotFrom({
        clientX: ((point.x + 1) / 2) * width,
        clientY: ((1 - point.y) / 2) * height,
      })?.id;
    });

    expect(found).toEqual(SPOTS.map((spot) => spot.id));
  });
});
