import type { Camera } from "three";
import { Plane, Raycaster, Vector2, Vector3 } from "three";

import type { Spot } from "@aceface/engine/roulette";

import { spotAt } from "@/lib/rouletteSpots";
import { ROULETTE_TABLE } from "@/lib/rouletteTable";

/** How far a mouse can move between its press and its release and still click. */
export const CLICK_SLACK_PX = 6;
const PRIMARY_BUTTON = 0;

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
  /** Whether a chip can go down now. A finger turns the table when none can. */
  readonly isBettingOpen: () => boolean;
  readonly aim: (spot: Spot | null) => void;
  readonly place: (spot: Spot) => void;
  /** A finger that's aiming mustn't turn the table too. */
  readonly holdCamera: (isHeld: boolean) => void;
  /** The table mustn't slide under a finger that's aiming. */
  readonly stillCamera: (isStill: boolean) => void;
  /** Any press but a finger's that aims, which the camera's controls turn the table by. */
  readonly pressCamera: (press: PointerEvent) => void;
};

export type LayoutPointer = {
  /** Aims again, since a pointer that hasn't moved is over another spot. */
  readonly cameraMoved: () => void;
  readonly stop: () => void;
};

/**
 * Bets by pointer. A chip goes on the spot that's lit, never on one found as
 * the pointer lifts, since the camera can have moved. A finger lights the spot under it, sliding changes the
 * spot and lifting places a chip, unless it's off the print or a second
 * finger came down. A mouse lights what it's over, and a click places
 * one. A pen does what a mouse does, as it does to the camera's controls.
 * The camera's controls listen further out than the canvas, so they hear of a
 * finger only once the camera is held.
 */
export function listenToLayout(
  canvas: HTMLElement,
  {
    spotUnder,
    isBettingOpen,
    aim,
    place,
    holdCamera,
    stillCamera,
    pressCamera,
  }: LayoutPointerHandlers,
): LayoutPointer {
  const fingers = new Set<number>();
  let aimingFinger: number | null = null;
  let isCameraHeld = false;
  let pressedAt: ScreenPoint | null = null;
  let isDragging = false;
  /** Where the pointer that aims is, or null while none does. */
  let aimedFrom: ScreenPoint | null = null;
  let litSpot: Spot | null = null;

  function aimFrom(point: ScreenPoint | null): void {
    aimedFrom =
      point === null
        ? null
        : { clientX: point.clientX, clientY: point.clientY };
    litSpot = aimedFrom === null ? null : spotUnder(aimedFrom);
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

  function onMouseMove(event: PointerEvent): void {
    if (event.buttons === 0) {
      // A release outside the window was never heard.
      pressedAt = null;
      isDragging = false;
    } else if (
      pressedAt === null ||
      Math.hypot(
        event.clientX - pressedAt.clientX,
        event.clientY - pressedAt.clientY,
      ) >= CLICK_SLACK_PX
    ) {
      isDragging = true;
    }
    aimFrom(isDragging ? null : event);
  }

  function onDown(event: PointerEvent): void {
    if (event.pointerType === "touch") {
      onTouchDown(event);
      return;
    }
    pressCamera(event);
    if (event.button === PRIMARY_BUTTON) {
      const { clientX, clientY } = event;
      pressedAt = { clientX, clientY };
      isDragging = false;
      aimFrom(event);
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
    const isClick =
      event.button === PRIMARY_BUTTON && pressedAt !== null && !isDragging;
    pressedAt = null;
    isDragging = false;
    if (isClick && litSpot !== null) {
      place(litSpot);
    }
    aimFrom(event);
  }

  function onCancel(event: PointerEvent): void {
    if (event.pointerType === "touch") {
      liftFinger(event.pointerId);
    } else {
      pressedAt = null;
      aimFrom(null);
    }
  }

  function onLeave(event: PointerEvent): void {
    if (event.pointerType !== "touch") {
      aimFrom(null);
    }
  }

  const listeners = [
    ["pointerdown", onDown],
    ["pointermove", onMove],
    ["pointerup", onUp],
    ["pointercancel", onCancel],
    ["pointerleave", onLeave],
  ] as const;
  for (const [type, listener] of listeners) {
    canvas.addEventListener(type, listener);
  }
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
      aimFrom(null);
      holdCamera(false);
      stillCamera(false);
    },
  };
}
