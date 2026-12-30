// @vitest-environment happy-dom
import CameraControls from "camera-controls";
import { MathUtils, PerspectiveCamera } from "three";
import { afterEach, expect, it, vi } from "vitest";

import {
  ORBIT_MOUSE_BUTTONS,
  ORBIT_TOUCHES,
} from "@/scene/common/controls/orbitInputs";
import { sendHome } from "@/scene/common/controls/sendHome";
import { holdInputs } from "@/scene/roulette/camera/holdInputs";
import { holdStill } from "@/scene/roulette/camera/holdStill";
import {
  clock,
  installCameraControls,
  LANDED_FRAMES,
  LAYOUT,
  PARTWAY_FRAMES,
  SCREEN,
} from "@/scene/roulette/camera/testing";
import {
  CLOSEST_POLAR,
  layoutView,
  MAX_DISTANCE,
  MAX_POLAR,
  viewPose,
  wheelView,
} from "@/scene/roulette/camera/views";
import {
  followWheelArc,
  liftAt,
  MIN_WHEEL_POLAR,
  pinchAsScroll,
} from "@/scene/roulette/camera/wheelArc";

const VIEW = wheelView(SCREEN);
const FAR_PX = 3000;
const NOTCH_PX = 100;
const PRESS_PX = 400;
const DRAG_PX = 40;
/** Past straight down from the start. */
const STEEP_DRAG_PX = 200;
const LEFT_BUTTON = 1;
const PINCH_PX = 100;
const SPREAD_PX = 300;
const PINCH_STEPS = 10;

installCameraControls();

afterEach(() => {
  document.body.replaceChildren();
});

/** Controls on their way from the layout to the wheel, as a spin starts, and what a player does to them. */
function watching(frames = LANDED_FRAMES) {
  const camera = new PerspectiveCamera();
  const controls = new CameraControls(camera);
  controls.mouseButtons = ORBIT_MOUSE_BUTTONS;
  controls.touches = ORBIT_TOUCHES;
  controls.minDistance = VIEW.closest;
  controls.maxDistance = MAX_DISTANCE;
  controls.minPolarAngle = MIN_WHEEL_POLAR;
  controls.maxPolarAngle = MAX_POLAR;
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
  pinchAsScroll(canvas);
  const play = (count = LANDED_FRAMES) => {
    for (let index = 0; index < count; index += 1) {
      controls.update(clock.getDelta());
    }
  };
  sendHome(controls, clock, LAYOUT, false);
  play(1);
  sendHome(controls, clock, viewPose(VIEW), true);
  followWheelArc(controls, VIEW);
  play(frames);

  const fire = (type: string, x: number, y: number, buttons: number) =>
    canvas.dispatchEvent(
      new PointerEvent(type, {
        pointerType: "mouse",
        pointerId: 1,
        clientX: x,
        clientY: y,
        buttons,
        bubbles: true,
        cancelable: true,
      }),
    );
  const touch = (type: string, pointerId: number, x: number) =>
    canvas.dispatchEvent(
      new PointerEvent(type, {
        pointerType: "touch",
        pointerId,
        clientX: x,
        clientY: PRESS_PX,
        buttons: type === "pointerup" ? 0 : LEFT_BUTTON,
        bubbles: true,
        cancelable: true,
      }),
    );
  const press = () => fire("pointerdown", PRESS_PX, PRESS_PX, LEFT_BUTTON);
  const release = () => fire("pointerup", PRESS_PX, PRESS_PX, 0);
  return {
    camera,
    controls,
    play,
    press,
    release,
    slide: (px: number) =>
      fire("pointermove", PRESS_PX + px, PRESS_PX + px, LEFT_BUTTON),
    /** Two fingers that start this far apart and end that far. */
    pinch(fromPx: number, toPx: number) {
      touch("pointerdown", 1, 0);
      touch("pointerdown", 2, fromPx);
      for (let step = 1; step <= PINCH_STEPS; step += 1) {
        play(1);
        touch(
          "pointermove",
          2,
          MathUtils.lerp(fromPx, toPx, step / PINCH_STEPS),
        );
      }
      touch("pointerup", 2, toPx);
      touch("pointerup", 1, 0);
      play();
    },
    /** Scrolls, or pinches a trackpad: in with a negative delta. */
    wheel(deltaY: number, ctrlKey = false, forFrames = LANDED_FRAMES) {
      const event = new WheelEvent("wheel", {
        deltaY,
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(event, "ctrlKey", { value: ctrlKey });
      canvas.dispatchEvent(event);
      play(forFrames);
    },
    drag(x: number, y: number) {
      press();
      play(1);
      fire("pointermove", PRESS_PX + x, PRESS_PX + y, LEFT_BUTTON);
      play(1);
      fire("pointerup", PRESS_PX + x, PRESS_PX + y, 0);
      play();
    },
  };
}

it.each([
  { how: "a scroll", isPinch: false },
  { how: "a trackpad's pinch", isPinch: true },
])("ends at the closest and its tilt, zooming in by $how", ({ isPinch }) => {
  const { controls, wheel } = watching();

  wheel(-FAR_PX, isPinch);

  expect([controls.distance, controls.polarAngle]).toEqual([
    expect.closeTo(VIEW.closest),
    expect.closeTo(CLOSEST_POLAR),
  ]);
});

it("ends at the closest and its tilt, spreading two fingers", () => {
  const { controls, pinch } = watching();

  pinch(PINCH_PX, SPREAD_PX);

  expect([controls.distance, controls.polarAngle]).toEqual([
    expect.closeTo(VIEW.closest),
    expect.closeTo(CLOSEST_POLAR),
  ]);
});

it("comes back to the start's tilt, pinching two fingers", () => {
  const { controls, pinch } = watching();
  pinch(PINCH_PX, SPREAD_PX);

  pinch(SPREAD_PX, PINCH_PX);

  expect(controls.polarAngle).toBeCloseTo(VIEW.polar);
});

it.each([
  { what: "is held", slidePx: 0 },
  { what: "slides", slidePx: DRAG_PX },
])("stays still while a press that aims $what during a zoom", ({ slidePx }) => {
  const { controls, play, press, slide, wheel } = watching();
  wheel(-NOTCH_PX, false, PARTWAY_FRAMES);
  holdInputs(controls, true);
  holdStill(controls, clock);
  const stopped = controls.polarAngle;

  press();
  play(1);
  slide(slidePx);
  play();

  expect(controls.polarAngle).toBeCloseTo(stopped);
});

it("doesn't zoom the lens on a trackpad's pinch", () => {
  const { camera, wheel } = watching();

  wheel(-FAR_PX, true);

  expect(camera.zoom).toBe(1);
});

it("tips up partway on the way in", () => {
  const { controls, wheel } = watching();

  wheel(-NOTCH_PX / 2);

  expect(controls.polarAngle).toBeGreaterThan(CLOSEST_POLAR);
  expect(controls.polarAngle).toBeLessThan(VIEW.polar);
});

it("comes back to the start's tilt, zooming out", () => {
  const { controls, wheel } = watching();
  wheel(-FAR_PX);

  wheel(FAR_PX);

  expect(controls.polarAngle).toBeCloseTo(VIEW.polar);
});

it("loses a drag's tilt on the way in", () => {
  const { controls, wheel, drag } = watching();
  drag(0, -DRAG_PX);

  wheel(-FAR_PX);

  expect(controls.polarAngle).toBeCloseTo(CLOSEST_POLAR);
});

it("has a drag's tilt again on the way out", () => {
  const { controls, wheel, drag } = watching();
  drag(0, -DRAG_PX);
  const tilted = controls.polarAngle;
  wheel(-FAR_PX);

  wheel(FAR_PX);

  expect(tilted).toBeGreaterThan(VIEW.polar + MathUtils.degToRad(5));
  expect(controls.polarAngle).toBeCloseTo(tilted);
});

it("keeps no tilt from drags at the closest", () => {
  const { controls, wheel, drag } = watching();
  wheel(-FAR_PX);
  drag(0, -DRAG_PX);
  drag(0, DRAG_PX);

  wheel(FAR_PX);

  expect(controls.polarAngle).toBeCloseTo(VIEW.polar);
});

it("keeps the closest's tilt after a drag there", () => {
  const { controls, wheel, drag } = watching();
  wheel(-FAR_PX);

  drag(0, -DRAG_PX);

  expect(controls.polarAngle).toBeCloseTo(CLOSEST_POLAR);
});

it("lets a drag at the start go to straight down", () => {
  const { controls, drag } = watching();

  drag(0, STEEP_DRAG_PX);

  expect(controls.polarAngle).toBeCloseTo(MIN_WHEEL_POLAR);
});

it("turns round the wheel at the closest", () => {
  const { controls, wheel, drag } = watching();
  wheel(-FAR_PX);
  const before = controls.azimuthAngle;

  drag(DRAG_PX, 0);

  expect(Math.abs(controls.azimuthAngle - before)).toBeGreaterThan(0.1);
});

it("keeps its turn at the closest when a press that aims holds it", () => {
  const { controls, play, wheel, drag } = watching();
  wheel(-FAR_PX);
  drag(DRAG_PX, 0);
  const turned = controls.azimuthAngle;
  void controls.dollyTo(VIEW.distance, true);
  play(1);

  holdStill(controls, clock)?.();
  play();

  expect(controls.azimuthAngle).toBeCloseTo(turned);
});

it("ends on the arc after a press partway to the wheel", () => {
  const { controls, play, press, release } = watching(PARTWAY_FRAMES);

  press();
  play(1);
  release();
  play();

  expect(controls.polarAngle).toBeCloseTo(VIEW.polar);
});

it("counts no tilt from a press partway through a zoom", () => {
  const { controls, play, press, release, wheel } = watching();
  wheel(-FAR_PX);
  void controls.dollyTo(VIEW.distance, true);
  void controls.rotatePolarTo(VIEW.polar, true);
  play(PARTWAY_FRAMES);
  press();
  play(1);
  release();
  play();

  wheel(FAR_PX);

  expect(controls.polarAngle).toBeCloseTo(VIEW.polar);
});

it.each([
  { where: "at the wheel", at: VIEW.target, liftPx: VIEW.liftPx },
  { where: "at the layout", at: layoutView(SCREEN).target, liftPx: 0 },
])("lifts the picture by $liftPx px $where", ({ at, liftPx }) => {
  const { x, y, z } = at;
  const target = new PerspectiveCamera().position.set(x, y, z);

  expect(liftAt(target, VIEW, layoutView(SCREEN))).toBeCloseTo(liftPx);
});
