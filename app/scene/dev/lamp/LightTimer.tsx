import { useEffect } from "react";
import type { Camera, Scene, WebGLRenderer } from "three";
import { useThree } from "@react-three/fiber";
import { useAtom, useSetAtom } from "jotai";

import type { LampLight } from "@/scene/dev/lamp/lamp";
import { isTimingAtom, timingsAtom } from "@/scene/dev/lamp/lampAtoms";

const WARM_UP_FRAMES = 30;
const TIMED_FRAMES = 120;

/** Draws a frame, shadows included, and waits for the GPU by reading a pixel of it. */
function drawAndWait(gl: WebGLRenderer, scene: Scene, camera: Camera): void {
  gl.render(scene, camera);
  const context = gl.getContext();
  context.readPixels(
    0,
    0,
    1,
    1,
    context.RGBA,
    context.UNSIGNED_BYTE,
    new Uint8Array(4),
  );
}

function frameMs(gl: WebGLRenderer, scene: Scene, camera: Camera): number {
  for (let frame = 0; frame < WARM_UP_FRAMES; frame++) {
    drawAndWait(gl, scene, camera);
  }
  const start = performance.now();
  for (let frame = 0; frame < TIMED_FRAMES; frame++) {
    drawAndWait(gl, scene, camera);
  }
  return (performance.now() - start) / TIMED_FRAMES;
}

/** Times the light on screen when the panel asks. The screen's refresh rate would hide the difference in a frame rate. */
export function LightTimer({ light }: { readonly light: LampLight }) {
  const [isTiming, setIsTiming] = useAtom(isTimingAtom);
  const setTimings = useSetAtom(timingsAtom);
  const get = useThree((state) => state.get);
  useEffect(() => {
    if (!isTiming) {
      return;
    }
    const { gl, scene, camera } = get();
    const timing = { light, frameMs: frameMs(gl, scene, camera) };
    setTimings((timings) => [...timings, timing]);
    setIsTiming(false);
  }, [get, isTiming, light, setIsTiming, setTimings]);
  return null;
}
