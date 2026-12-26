import type { Camera } from "three";
import { Plane, Raycaster, Vector2, Vector3 } from "three";

import type { Spot } from "@aceface/engine/roulette";

import { spotAt } from "@/lib/rouletteSpots";
import { ROULETTE_TABLE } from "@/lib/rouletteTable";

const LEFT_BUTTON = 0;
const RIGHT_BUTTON = 2;
/** How far the wheel turns to move a chip. Browsers say a notch is anything from about 67 to 180px. */
const NOTCH_PX = 60;
const LINES_PER_NOTCH = 3;
const LINE_PX = NOTCH_PX / LINES_PER_NOTCH;
/** How long the wheel rests before a scroll that zoomed can bet. */
const ZOOM_PAUSE_MS = 200;

const FELT_PLANE = new Plane(new Vector3(0, 1, 0), -ROULETTE_TABLE.felt.y);

/** A point on the page, in CSS pixels. */
type ScreenPoint = { readonly clientX: number; readonly clientY: number };

/** The bet printed under a point on the screen, or null off the layout. */
export function createSpotFinder(
  camera: Camera,
  canvas: HTMLElement,
): (at: ScreenPoint) => Spot | null {
  const raycaster = new Raycaster();
  const hit = new Vector3();
  return ({ clientX, clientY }) => {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    raycaster.setFromCamera(
      new Vector2(
        ((clientX - left) / width) * 2 - 1,
        1 - ((clientY - top) / height) * 2,
      ),
      camera,
    );
    return raycaster.ray.intersectPlane(FELT_PLANE, hit) === null
      ? null
      : spotAt(hit);
  };
}

export type LayoutPointerHandlers = {
  readonly spotUnder: (at: ScreenPoint) => Spot | null;
  /** Whether a chip can go down now. A press turns the table when none can. */
  readonly isBettingOpen: () => boolean;
  readonly aim: (spot: Spot | null) => void;
  readonly place: (spot: Spot) => void;
  readonly takeBack: (spot: Spot) => void;
  /** A press that's aiming mustn't turn the table too. */
  readonly holdCamera: (isHeld: boolean) => void;
  /** The table mustn't slide under a press that's aiming. */
  readonly stillCamera: (isStill: boolean) => void;
  /** Any press that doesn't aim, which the camera's controls turn the table by. */
  readonly pressCamera: (press: PointerEvent) => void;
};

export type LayoutPointer = {
  /** Aims again, since a pointer that hasn't moved is over another spot. */
  readonly cameraMoved: () => void;
  readonly stop: () => void;
};

/** The camera's controls let the menu open while they're held, and stop hearing the press. */
function blockMenu(event: Event): void {
  event.preventDefault();
  event.stopPropagation();
}

/**
 * Bets by pointer. A chip goes on the spot that's lit, never on one found as
 * the pointer lifts, since the camera can have moved. A press on a spot lights
 * it, sliding changes the spot and lifting places a chip, unless it's off the
 * print or a second finger came down. A mouse also lights what it's over, its
 * right button takes a chip back, and its wheel does either. A pen does what a
 * mouse does, as it does to the camera's controls. Those listen further out
 * than the canvas, so they hear of a press only once the camera is held, and
 * of the wheel only when it moves no chip.
 */
export function listenToLayout(
  canvas: HTMLElement,
  {
    spotUnder,
    isBettingOpen,
    aim,
    place,
    takeBack,
    holdCamera,
    stillCamera,
    pressCamera,
  }: LayoutPointerHandlers,
): LayoutPointer {
  const fingers = new Set<number>();
  let aimingFinger: number | null = null;
  let isCameraHeld = false;
  /** The button of the mouse's or pen's press that aims, or null while none does. */
  let aimingButton: number | null = null;
  /** How far the wheel has turned over the lit spot since it last moved a chip. */
  let wheeledPx = 0;
  /** When the wheel last zoomed, on the clock of the events' own times. */
  let zoomedAt = -Infinity;
  /** Where the pointer that aims is, or null while none does. */
  let aimedFrom: ScreenPoint | null = null;
  let litSpot: Spot | null = null;

  function aimFrom(point: ScreenPoint | null): void {
    aimedFrom =
      point === null
        ? null
        : { clientX: point.clientX, clientY: point.clientY };
    const spot = aimedFrom === null ? null : spotUnder(aimedFrom);
    if (spot?.id !== litSpot?.id) {
      wheeledPx = 0;
    }
    litSpot = spot;
    aim(litSpot);
  }

  function stopAimingFinger(): void {
    aimingFinger = null;
    aimFrom(null);
    stillCamera(false);
  }

  function liftFinger(id: number): void {
    fingers.delete(id);
    if (aimingFinger === id) {
      stopAimingFinger();
    }
    if (isCameraHeld && fingers.size === 0) {
      isCameraHeld = false;
      holdCamera(false);
    }
  }

  function onTouchDown(event: PointerEvent): void {
    fingers.add(event.pointerId);
    if (fingers.size > 1) {
      if (aimingFinger !== null) {
        stopAimingFinger();
      }
      return;
    }
    if (isBettingOpen() && spotUnder(event) !== null) {
      aimingFinger = event.pointerId;
      isCameraHeld = true;
      holdCamera(true);
      stillCamera(true);
      aimFrom(event);
    } else {
      pressCamera(event);
    }
  }

  function endMousePress(): void {
    if (aimingButton !== null) {
      aimingButton = null;
      holdCamera(false);
      stillCamera(false);
    }
  }

  function onMouseDown(event: PointerEvent): void {
    endMousePress();
    const canAim =
      event.button === LEFT_BUTTON || event.button === RIGHT_BUTTON;
    if (canAim && isBettingOpen() && spotUnder(event) !== null) {
      // Has the canvas hear a release outside it.
      canvas.setPointerCapture(event.pointerId);
      aimingButton = event.button;
      holdCamera(true);
      stillCamera(true);
      aimFrom(event);
    } else {
      aimFrom(null);
      pressCamera(event);
    }
  }

  function onMouseMove(event: PointerEvent): void {
    const isHovering = event.buttons === 0;
    if (isHovering) {
      // Its release was never heard.
      endMousePress();
    }
    aimFrom(isHovering || aimingButton !== null ? event : null);
  }

  function onMouseUp(event: PointerEvent): void {
    const button = aimingButton;
    const spot = litSpot;
    endMousePress();
    if (button !== null && spot !== null) {
      if (button === LEFT_BUTTON) {
        place(spot);
      } else {
        takeBack(spot);
      }
    }
    aimFrom(event);
  }

  function onDown(event: PointerEvent): void {
    if (event.pointerType === "touch") {
      onTouchDown(event);
    } else {
      onMouseDown(event);
    }
  }

  function onMove(event: PointerEvent): void {
    if (event.pointerType !== "touch") {
      onMouseMove(event);
    } else if (event.pointerId === aimingFinger) {
      aimFrom(event);
    }
  }

  function onUp(event: PointerEvent): void {
    if (event.pointerType === "touch") {
      const spot = event.pointerId === aimingFinger ? litSpot : null;
      liftFinger(event.pointerId);
      if (spot !== null) {
        place(spot);
      }
      return;
    }
    onMouseUp(event);
  }

  function onCancel(event: PointerEvent): void {
    if (event.pointerType === "touch") {
      liftFinger(event.pointerId);
    } else {
      endMousePress();
      aimFrom(null);
    }
  }

  /** Follows every release too, which has ended the press by then. */
  function onCaptureLost(event: PointerEvent): void {
    if (event.pointerType !== "touch" && aimingButton !== null) {
      onCancel(event);
    }
  }

  function onLeave(event: PointerEvent): void {
    if (event.pointerType !== "touch") {
      aimFrom(null);
    }
  }

  function onWheel(event: WheelEvent): void {
    // Zooming in can bring a spot under a pointer that was off the layout.
    const isStillZooming = event.timeStamp - zoomedAt < ZOOM_PAUSE_MS;
    const isTurningTable = event.buttons !== 0 && aimingButton === null;
    // A trackpad's pinch comes as the wheel with Ctrl.
    if (
      isStillZooming ||
      event.ctrlKey ||
      isTurningTable ||
      !isBettingOpen() ||
      spotUnder(event) === null
    ) {
      zoomedAt = event.timeStamp;
      wheeledPx = 0;
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    aimFrom(event);
    // Firefox gives lines only to a page that reads the mode before the delta.
    const pxPerUnit =
      event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : LINE_PX;
    wheeledPx += event.deltaY * pxPerUnit;
    if (litSpot !== null && Math.abs(wheeledPx) >= NOTCH_PX) {
      if (wheeledPx < 0) {
        place(litSpot);
      } else {
        takeBack(litSpot);
      }
      wheeledPx = 0;
    }
  }

  const listeners = [
    ["pointerdown", onDown],
    ["pointermove", onMove],
    ["pointerup", onUp],
    ["pointercancel", onCancel],
    ["lostpointercapture", onCaptureLost],
    ["pointerleave", onLeave],
  ] as const;
  for (const [type, listener] of listeners) {
    canvas.addEventListener(type, listener);
  }
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("contextmenu", blockMenu);
  return {
    cameraMoved() {
      if (aimedFrom !== null) {
        aimFrom(aimedFrom);
      }
    },
    stop() {
      for (const [type, listener] of listeners) {
        canvas.removeEventListener(type, listener);
      }
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", blockMenu);
      aimFrom(null);
      holdCamera(false);
      stillCamera(false);
    },
  };
}
