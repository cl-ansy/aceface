// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";

import { resumeAfterClick } from "@/scene/roulette/camera/resumeAfterClick";
import {
  clock,
  LANDED_FRAMES,
  LAYOUT,
  PARTWAY_FRAMES,
  returning,
  SCREEN,
  installCameraControls,
} from "@/scene/roulette/camera/testing";

const PRESS = { x: 100, y: 100 };
const SLIP_PX = 3;
const DRAG_PX = 80;
const LEFT_BUTTON = 1;

installCameraControls();
afterEach(() => {
  document.body.replaceChildren();
});

/** The camera on its way back to the layout, over a canvas its controls listen around, as in the scene. */
function overCanvas(pointerType: "mouse" | "touch") {
  const table = returning(PARTWAY_FRAMES);
  const { controls, camera, play } = table;
  const frame = document.createElement("div");
  const canvas = document.createElement("canvas");
  frame.append(canvas);
  document.body.append(frame);
  frame.setPointerCapture = vi.fn();
  frame.releasePointerCapture = vi.fn();
  // A drag turns the table by its share of the screen, and happy-dom has no layout.
  frame.getBoundingClientRect = () =>
    new DOMRect(0, 0, SCREEN.width, SCREEN.height);
  controls.connect(frame);
  canvas.addEventListener("pointerdown", (press) => {
    resumeAfterClick(controls, clock, press);
  });
  const fire = (type: string, x: number, buttons: number) =>
    canvas.dispatchEvent(
      new PointerEvent(type, {
        pointerType,
        pointerId: 1,
        clientX: x,
        clientY: PRESS.y,
        buttons,
        bubbles: true,
        cancelable: true,
      }),
    );
  return {
    offLayout: () => camera.position.distanceTo(LAYOUT.position),
    press: () => fire("pointerdown", PRESS.x, LEFT_BUTTON),
    slide: (px: number) => fire("pointermove", PRESS.x + px, LEFT_BUTTON),
    release: (px = 0) => fire("pointerup", PRESS.x + px, 0),
    play,
  };
}

it.each(["mouse", "touch"] as const)(
  "sends the camera on to the layout after a click by %s",
  (kind) => {
    const { offLayout, press, slide, release, play } = overCanvas(kind);

    press();
    slide(SLIP_PX);
    play(PARTWAY_FRAMES);
    release(SLIP_PX);
    play(LANDED_FRAMES);

    expect(offLayout()).toBeCloseTo(0, 1);
  },
);

it.each(["mouse", "touch"] as const)(
  "leaves the camera where a drag by %s put it",
  (kind) => {
    const { offLayout, press, slide, release, play } = overCanvas(kind);

    press();
    slide(DRAG_PX);
    play(PARTWAY_FRAMES);
    release(DRAG_PX);
    play(LANDED_FRAMES);

    expect(offLayout()).toBeGreaterThan(1);
  },
);
