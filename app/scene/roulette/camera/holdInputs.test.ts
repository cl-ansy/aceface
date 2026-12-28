// @vitest-environment happy-dom
import { afterEach, expect, it } from "vitest";

import { holdInputs } from "@/scene/roulette/camera/holdInputs";
import {
  installCameraControls,
  LANDED_FRAMES,
  returning,
  SCREEN,
} from "@/scene/roulette/camera/testing";

const PRESS_PX = 100;
const DRAG_PX = 80;

installCameraControls();

afterEach(() => {
  document.body.replaceChildren();
});

/** Controls that are still, and how far a drag turns them. */
function stillControls() {
  const { controls, play } = returning(LANDED_FRAMES);
  const element = document.createElement("div");
  // A drag turns the table by its share of the screen, and happy-dom has no layout.
  element.getBoundingClientRect = () =>
    new DOMRect(0, 0, SCREEN.width, SCREEN.height);
  document.body.append(element);
  controls.connect(element);
  const fire = (type: string, clientX: number, held: number) =>
    element.dispatchEvent(
      new PointerEvent(type, {
        pointerType: "mouse",
        pointerId: 1,
        clientX,
        buttons: held,
        bubbles: true,
      }),
    );
  function drag(buttons: number): number {
    const before = controls.azimuthAngle;
    fire("pointerdown", PRESS_PX, buttons);
    play(1);
    fire("pointermove", PRESS_PX + DRAG_PX, buttons);
    play(1);
    fire("pointerup", PRESS_PX + DRAG_PX, 0);
    play(LANDED_FRAMES);
    return Math.abs(controls.azimuthAngle - before);
  }
  return { controls, drag };
}

const BUTTONS = [
  { button: "left", buttons: 1 },
  { button: "right", buttons: 2 },
];

it.each(BUTTONS)(
  "keeps a $button drag from turning the table while held",
  ({ buttons }) => {
    const { controls, drag } = stillControls();
    holdInputs(controls, true);

    expect(drag(buttons)).toBeCloseTo(0);
  },
);

it.each(BUTTONS)(
  "lets a $button drag turn the table once let go",
  ({ buttons }) => {
    const { controls, drag } = stillControls();
    holdInputs(controls, true);
    holdInputs(controls, false);

    expect(drag(buttons)).toBeGreaterThan(0.1);
  },
);
