import { request } from "@/session/request";

import { API_PATHS, MAX_FAILURE_TEXT_LENGTH } from "../../apiContract.ts";
import type { CanvasFailure } from "../../apiContract.ts";

export type FailureKind = CanvasFailure["kind"];

// three has no error class for this, only the message.
const NO_WEBGL_MESSAGE = "Error creating WebGL context";

export function failureKind(error: unknown): FailureKind {
  return error instanceof Error && error.message.includes(NO_WEBGL_MESSAGE)
    ? "noWebGL"
    : "crashed";
}

/**
 * Why the browser won't start WebGL, in its own words, or null if it doesn't
 * say. three only logs the reason, so this asks for a context again to hear it.
 */
export function webGLFailureReason(): string | null {
  const canvas = document.createElement("canvas");
  let reason: string | null = null;
  canvas.addEventListener("webglcontextcreationerror", (event) => {
    if ("statusMessage" in event && typeof event.statusMessage === "string") {
      reason = event.statusMessage.trim() || null;
    }
  });
  canvas.getContext("webgl2");
  return reason;
}

/** Puts the failure in the Worker's logs, since the player's console is all that has it otherwise. */
export async function reportFailure(
  kind: FailureKind,
  error: unknown,
  reason: string | null,
): Promise<void> {
  const { message, stack } =
    error instanceof Error ? error : { message: String(error), stack: null };
  await request(API_PATHS.canvasFailures, {
    method: "POST",
    body: JSON.stringify({
      kind,
      message: message.slice(0, MAX_FAILURE_TEXT_LENGTH),
      stack: stack?.slice(0, MAX_FAILURE_TEXT_LENGTH) ?? null,
      reason: reason?.slice(0, MAX_FAILURE_TEXT_LENGTH) ?? null,
    } satisfies CanvasFailure),
  });
}
