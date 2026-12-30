import CameraControls from "camera-controls";
import { MathUtils, Spherical, Vector3 } from "three";

import { MAX_POLAR } from "@/scene/roulette/camera/views";
import type { View, WheelView } from "@/scene/roulette/camera/views";

const { ACTION } = CameraControls;
const ROTATING = ACTION.ROTATE | ACTION.TOUCH_ROTATE;

/** As good as straight down. At 0 the camera's position no longer says which way it's turned. */
export const MIN_WHEEL_POLAR = 0.001;

/** How far out the camera is, from 0 at the closest to 1 at the start and past it. */
function shareOut(
  distance: number,
  { closest, distance: start }: WheelView,
): number {
  return MathUtils.clamp((distance - closest) / (start - closest), 0, 1);
}

/**
 * Tips the camera up as it nears the wheel, until it looks straight down at the
 * closest, and back as it leaves. The tilt a drag adds fades out on the way in.
 * Call it once the camera is sent to the view. Gives back what stops it.
 */
export function followWheelArc(
  controls: CameraControls,
  view: WheelView,
): () => void {
  const end = new Spherical();
  let playerTilt = 0;
  /** Where the controls' tilt was going when it was last read or sent. */
  let sentPolar = view.polar;

  function send(): void {
    const share = shareOut(controls.getSpherical(end, true).radius, view);
    const polar =
      MathUtils.lerp(MIN_WHEEL_POLAR, view.polar, share) + playerTilt * share;
    if (polar !== end.phi) {
      void controls.rotatePolarTo(polar, true);
    }
    sentPolar = controls.getSpherical(end, true).phi;
  }

  function onControl(): void {
    if ((controls.currentAction & ROTATING) !== 0) {
      const { phi, radius } = controls.getSpherical(end, true);
      // By its share, or drags at the closest, which show nothing, would add up
      // to a tilt on the way out.
      playerTilt = MathUtils.clamp(
        playerTilt + (phi - sentPolar) * shareOut(radius, view),
        MIN_WHEEL_POLAR - view.polar,
        MAX_POLAR - view.polar,
      );
    }
    send();
  }

  // A press stops the turn where it is, off the arc if the camera was moving.
  controls.addEventListener("controlstart", send);
  controls.addEventListener("control", onControl);
  return () => {
    controls.removeEventListener("controlstart", send);
    controls.removeEventListener("control", onControl);
  };
}

/** The wheel's lift, by how much of the way from the layout to the wheel the camera's target has come. */
export function liftAt(
  target: Vector3,
  wheel: WheelView,
  layout: View,
): number {
  const wheelTarget = new Vector3().copy(wheel.target);
  const share =
    1 - target.distanceTo(wheelTarget) / wheelTarget.distanceTo(layout.target);
  return wheel.liftPx * MathUtils.clamp(share, 0, 1);
}

/**
 * Hands a trackpad's pinch to the controls as a scroll. The browser sends it as
 * a wheel event with ctrlKey, which they always take to zoom the lens. They
 * listen further out than the canvas, so it's sent from there, where the layout
 * can't take it for a bet.
 */
export function pinchAsScroll(canvas: HTMLElement): () => void {
  function onWheel(event: WheelEvent): void {
    if (!event.ctrlKey) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const { deltaY, deltaMode, clientX, clientY } = event;
    canvas.parentElement?.dispatchEvent(
      new WheelEvent("wheel", {
        deltaY,
        deltaMode,
        clientX,
        clientY,
        bubbles: true,
        cancelable: true,
      }),
    );
  }
  canvas.addEventListener("wheel", onWheel, { passive: false });
  return () => canvas.removeEventListener("wheel", onWheel);
}
