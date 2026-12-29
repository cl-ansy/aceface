import type { WebGLRenderer } from "three";
import { addAfterEffect, invalidate } from "@react-three/fiber";

/** Asks for a frame, and resolves once it's rendered. */
export function nextRender(): Promise<void> {
  return new Promise((resolve) => {
    const stop = addAfterEffect(() => {
      stop();
      resolve();
    });
    invalidate();
  });
}

/** Resolves once the GPU has done everything it's been sent, to within a frame. */
export async function gpuDone(gl: WebGLRenderer): Promise<void> {
  const context = gl.getContext();
  if (!("fenceSync" in context)) {
    throw new Error("three's context isn't WebGL 2");
  }
  const sync = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (sync === null) {
    return;
  }
  context.flush();
  while (
    !context.isContextLost() &&
    context.getSyncParameter(sync, context.SYNC_STATUS) !== context.SIGNALED
  ) {
    await nextRender();
  }
  context.deleteSync(sync);
}
