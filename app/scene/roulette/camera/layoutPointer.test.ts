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
const RIGHT = 2;
const LEFT_BUTTON = 0;
const MIDDLE_BUTTON = 1;
const RIGHT_BUTTON = 2;
const OFF_PRINT = PRINT_END_PX + 1;
/** What Chrome gives for one notch of a mouse's wheel, and for a fast one. */
const NOTCH_PX = 100;
const FAST_NOTCH_PX = 1000;
const SMALL_STEP_PX = 25;
const FIREFOX_NOTCH_LINES = 3;
const NO_PAUSE_MS = 150;
const PAUSE_MS = 250;

const spotUnder = ({ clientX }: { readonly clientX: number }): Spot | null =>
  SPOTS[Math.floor(clientX / SPOT_PX)] ?? null;
const at = (index: number) => index * SPOT_PX + MIDDLE_PX;

type Kind = "touch" | "mouse" | "pen";

function layout({ isOpen = true } = {}) {
  const element = document.createElement("div");
  const capture = vi.fn();
  element.setPointerCapture = capture;
  const aimed: Array<string | null> = [];
  const placed: Array<string> = [];
  const takenBack: Array<string> = [];
  const holdCamera = vi.fn();
  const stillCamera = vi.fn();
  const pressCamera = vi.fn();
  let isBettingOpen = isOpen;
  let shiftPx = 0;
  const { cameraMoved, stop } = listenToLayout(element, {
    spotUnder: ({ clientX }) => spotUnder({ clientX: clientX + shiftPx }),
    isBettingOpen: () => isBettingOpen,
    aim: (spot) => aimed.push(spot?.id ?? null),
    place: (spot) => placed.push(spot.id),
    takeBack: (spot) => takenBack.push(spot.id),
    holdCamera,
    stillCamera,
    pressCamera,
  });
  function fire(
    type: string,
    pointerType: Kind,
    clientX: number,
    { pointerId = 1, buttons = LEFT, button = LEFT_BUTTON } = {},
  ) {
    element.dispatchEvent(
      new PointerEvent(type, {
        pointerType,
        pointerId,
        clientX,
        buttons,
        button,
      }),
    );
  }
  /** Turns the wheel, and says whether it was kept from the camera's controls. */
  function wheel(
    clientX: number,
    deltaY: number,
    { at: timeStamp = 0, ...init }: { at?: number } & WheelEventInit = {},
  ): boolean {
    const event = new WheelEvent("wheel", {
      deltaY,
      bubbles: true,
      cancelable: true,
    });
    // happy-dom's has no pointer.
    Object.assign(event, { clientX, ctrlKey: false, buttons: 0, ...init });
    Object.defineProperty(event, "timeStamp", { value: timeStamp });
    const heardFurtherOut = vi.fn();
    const frame = document.createElement("div");
    frame.append(element);
    frame.addEventListener("wheel", heardFurtherOut);
    element.dispatchEvent(event);
    return event.defaultPrevented && heardFurtherOut.mock.calls.length === 0;
  }
  return {
    element,
    capture,
    aimed,
    placed,
    takenBack,
    holdCamera,
    stillCamera,
    pressCamera,
    wheel,
    stop,
    /** The camera moves by this many spots, and the scene says so when it draws. */
    slideCamera(spots: number) {
      shiftPx += spots * SPOT_PX;
    },
    cameraMoved,
    lockBets() {
      isBettingOpen = false;
    },
    down: (kind: Kind, x: number, pointerId?: number) =>
      fire("pointerdown", kind, x, { pointerId }),
    move: (kind: Kind, x: number, buttons?: number) =>
      fire("pointermove", kind, x, { buttons }),
    up: (kind: Kind, x: number, pointerId?: number) =>
      fire("pointerup", kind, x, { pointerId, buttons: 0 }),
    /** A press of another button than the left. */
    press: (button: number, x: number) =>
      fire("pointerdown", "mouse", x, { button, buttons: RIGHT }),
    release: (button: number, x: number) =>
      fire("pointerup", "mouse", x, { button, buttons: 0 }),
    cancel: (kind: Kind = "touch") => fire("pointercancel", kind, 0),
    loseCapture: () => fire("lostpointercapture", "mouse", 0),
    leave: () => fire("pointerleave", "mouse", 0, { buttons: 0 }),
  };
}

const id = (index: number) => SPOTS[index]?.id;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the camera's controls", () => {
  it.each(["touch", "mouse", "pen"] as const)(
    "hear of a press by %s off the print",
    (kind) => {
      const { pressCamera, down } = layout();
      down(kind, OFF_PRINT);

      expect(pressCamera).toHaveBeenCalledOnce();
    },
  );

  it.each(["touch", "mouse", "pen"] as const)(
    "don't hear of a press by %s that aims",
    (kind) => {
      const { pressCamera, down } = layout();
      down(kind, at(3));

      expect(pressCamera).not.toHaveBeenCalled();
    },
  );

  it("hear of a mouse's middle button on a spot", () => {
    const { pressCamera, press } = layout();
    press(MIDDLE_BUTTON, at(3));

    expect(pressCamera).toHaveBeenCalledOnce();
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

  it("changes the spot by sliding, and still lights it after the release", () => {
    const { aimed, placed, down, move, up } = layout();
    down("mouse", at(3));
    move("mouse", at(7));
    up("mouse", at(7));

    expect([aimed, placed]).toEqual([[id(3), id(7), id(7)], [id(7)]]);
  });

  it("calls it off by sliding off the print", () => {
    const { placed, down, move, up } = layout();
    down("mouse", at(3));
    move("mouse", OFF_PRINT);
    up("mouse", OFF_PRINT);

    expect(placed).toEqual([]);
  });

  it("holds the camera while it aims", () => {
    const { holdCamera, stillCamera, down, up } = layout();
    down("mouse", at(3));
    up("mouse", at(3));

    expect([holdCamera.mock.calls, stillCamera.mock.calls]).toEqual([
      [[true], [false]],
      [[true], [false]],
    ]);
  });

  it("is heard outside the canvas while it aims", () => {
    const { capture, down } = layout();
    down("mouse", at(3));

    expect(capture).toHaveBeenCalledOnce();
  });

  it.each([
    { where: "off the print", x: OFF_PRINT, isOpen: true },
    { where: "a spot with betting closed", x: at(3), isOpen: false },
  ])(
    "turns the table with a drag from $where, even one released on a spot",
    ({ x, isOpen }) => {
      const { aimed, placed, holdCamera, down, move, up } = layout({ isOpen });
      down("mouse", x);
      move("mouse", at(5));
      up("mouse", at(5));

      expect([aimed, placed, holdCamera.mock.calls]).toEqual([
        [null, null, id(5)],
        [],
        [],
      ]);
    },
  );

  it("takes a chip back with its right button", () => {
    const { placed, takenBack, press, release } = layout();
    press(RIGHT_BUTTON, at(3));
    release(RIGHT_BUTTON, at(3));

    expect([placed, takenBack]).toEqual([[], [id(3)]]);
  });

  it("goes by the button it pressed first", () => {
    const { placed, takenBack, press, release } = layout();
    press(RIGHT_BUTTON, at(3));
    release(LEFT_BUTTON, at(3));

    expect([placed, takenBack]).toEqual([[], [id(3)]]);
  });

  it("opens no menu", () => {
    const { element } = layout();
    const event = new MouseEvent("contextmenu", { cancelable: true });
    element.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
  });

  it("keeps the menu's event from the camera's controls", () => {
    const { element } = layout();
    const frame = document.createElement("div");
    const heardFurtherOut = vi.fn();
    frame.append(element);
    frame.addEventListener("contextmenu", heardFurtherOut);
    element.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));

    expect(heardFurtherOut).not.toHaveBeenCalled();
  });

  it("lets go of the camera when bets lock before its release", () => {
    const { holdCamera, stillCamera, down, lockBets, up } = layout();
    down("mouse", at(3));
    lockBets();
    up("mouse", at(3));

    expect([holdCamera.mock.lastCall, stillCamera.mock.lastCall]).toEqual([
      [false],
      [false],
    ]);
  });

  it("lets go of the camera when it's stopped during a press", () => {
    const { holdCamera, stillCamera, down, stop } = layout();
    down("mouse", at(3));
    stop();

    expect([holdCamera.mock.lastCall, stillCamera.mock.lastCall]).toEqual([
      [false],
      [false],
    ]);
  });

  it.each([
    {
      what: "the browser cancels it",
      end: ({ cancel }: ReturnType<typeof layout>) => cancel("mouse"),
    },
    {
      what: "its capture is lost",
      end: ({ loseCapture }: ReturnType<typeof layout>) => loseCapture(),
    },
    {
      what: "its release went unheard",
      end: ({ move }: ReturnType<typeof layout>) => move("mouse", at(3), 0),
    },
  ])("lets go of the camera and bets nothing when $what", ({ end }) => {
    const table = layout();
    table.down("mouse", at(3));
    end(table);
    table.up("mouse", at(3));

    expect([table.holdCamera.mock.calls, table.placed]).toEqual([
      [[true], [false]],
      [],
    ]);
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

  it("changes the spot by sliding", () => {
    const { placed, down, move, up } = layout();
    down("pen", at(3));
    move("pen", at(7));
    up("pen", at(7));

    expect(placed).toEqual([id(7)]);
  });
});

describe("the wheel", () => {
  it("places a chip on a notch up", () => {
    const { placed, takenBack, wheel } = layout();
    wheel(at(3), -NOTCH_PX);

    expect([placed, takenBack]).toEqual([[id(3)], []]);
  });

  it("takes one back on a notch down", () => {
    const { placed, takenBack, wheel } = layout();
    wheel(at(3), NOTCH_PX);

    expect([placed, takenBack]).toEqual([[], [id(3)]]);
  });

  it("counts Firefox's lines", () => {
    const { placed, wheel } = layout();
    wheel(at(3), -FIREFOX_NOTCH_LINES, {
      deltaMode: WheelEvent.DOM_DELTA_LINE,
    });

    expect(placed).toEqual([id(3)]);
  });

  it("adds small steps up to a notch", () => {
    const { placed, wheel } = layout();
    wheel(at(3), -SMALL_STEP_PX);
    wheel(at(3), -SMALL_STEP_PX);
    const before = [...placed];
    wheel(at(3), -SMALL_STEP_PX);

    expect([before, placed]).toEqual([[], [id(3)]]);
  });

  it("starts its count over on another spot", () => {
    const { placed, wheel } = layout();
    wheel(at(3), -SMALL_STEP_PX);
    wheel(at(3), -SMALL_STEP_PX);
    wheel(at(4), -SMALL_STEP_PX);

    expect(placed).toEqual([]);
  });

  it("moves one chip on a fast notch, and carries nothing over", () => {
    const { placed, wheel } = layout();
    wheel(at(3), -FAST_NOTCH_PX);
    wheel(at(3), -SMALL_STEP_PX);

    expect(placed).toEqual([id(3)]);
  });

  it("keeps zooming onto a spot until it pauses", () => {
    const { placed, wheel } = layout();
    const kept = [
      wheel(OFF_PRINT, -NOTCH_PX, { at: 0 }),
      wheel(at(3), -NOTCH_PX, { at: NO_PAUSE_MS }),
      wheel(at(3), -NOTCH_PX, { at: 2 * NO_PAUSE_MS }),
    ];

    expect([kept, placed]).toEqual([[false, false, false], []]);
  });

  it("bets again once a zoom has paused", () => {
    const { placed, wheel } = layout();
    wheel(OFF_PRINT, -NOTCH_PX, { at: 0 });
    wheel(at(3), -NOTCH_PX, { at: PAUSE_MS });

    expect(placed).toEqual([id(3)]);
  });

  it("drops a part of a notch when a zoom starts", () => {
    const { placed, wheel } = layout();
    wheel(at(3), -2 * SMALL_STEP_PX, { at: 0 });
    wheel(at(3), -SMALL_STEP_PX, { at: 0, ctrlKey: true });
    wheel(at(3), -SMALL_STEP_PX, { at: PAUSE_MS });

    expect(placed).toEqual([]);
  });

  it("is kept from the camera over a spot", () => {
    const { wheel } = layout();

    expect(wheel(at(3), -SMALL_STEP_PX)).toBe(true);
  });

  it.each([
    { when: "off the print", x: OFF_PRINT, isOpen: true, init: {} },
    { when: "while bets are locked", x: at(3), isOpen: false, init: {} },
    { when: "on a pinch", x: at(3), isOpen: true, init: { ctrlKey: true } },
    {
      when: "while a drag turns the table",
      x: at(3),
      isOpen: true,
      init: { buttons: LEFT },
    },
  ])("is left to the camera $when", ({ x, isOpen, init }) => {
    const { placed, wheel } = layout({ isOpen });

    expect([wheel(x, -NOTCH_PX, init), placed]).toEqual([false, []]);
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
  const { placed, stop, down, up, wheel } = layout();
  stop();
  down("touch", at(3));
  up("touch", at(3));
  wheel(at(3), -NOTCH_PX);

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
