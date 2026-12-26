import { invalidate } from "@react-three/fiber";
import type { RootState } from "@react-three/fiber";
import type CameraControls from "camera-controls";

import { sendHome } from "@/scene/common/controls/sendHome";
import { endPose } from "@/scene/roulette/camera/holdStill";

/** How far a pointer can move between its press and its release and still click. */
const CLICK_SLACK_PX = 6;

/**
 * The controls stop the camera's turn at any press, though not its move, which
 * leaves it between two views. Sends it on when the press ends as a click. A
 * drag leaves it where the player put it. Call it before the controls hear
 * the press. Gives back what calls it off.
 */
export function resumeAfterClick(
  controls: CameraControls,
  clock: Pick<RootState["clock"], "getDelta">,
  press: PointerEvent,
): () => void {
  if (!controls.active) {
    return () => undefined;
  }
  const end = endPose(controls);
  const heard = new AbortController();
  const callOff = () => heard.abort();

  function isClick({ clientX, clientY }: PointerEvent): boolean {
    return (
      Math.hypot(clientX - press.clientX, clientY - press.clientY) <
      CLICK_SLACK_PX
    );
  }

  function onMove(event: PointerEvent): void {
    if (event.pointerId === press.pointerId && !isClick(event)) {
      callOff();
    }
  }

  function onEnd(event: PointerEvent): void {
    if (event.pointerId === press.pointerId) {
      callOff();
      sendHome(controls, clock, end, true);
      // The camera can be still by now, with nothing to ask for a frame.
      invalidate();
    }
  }

  // A second finger zooms.
  function onDown(event: PointerEvent): void {
    if (event.pointerId !== press.pointerId) {
      callOff();
    }
  }

  // The window, since the release can be off the canvas.
  const { signal } = heard;
  window.addEventListener("pointermove", onMove, { signal });
  window.addEventListener("pointerup", onEnd, { signal });
  window.addEventListener("pointercancel", onEnd, { signal });
  window.addEventListener("pointerdown", onDown, { signal });
  return callOff;
}
