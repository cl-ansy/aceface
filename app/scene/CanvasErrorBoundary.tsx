import type { ReactNode } from "react";
import { Component } from "react";

import { Button } from "@/components/ui/Button";

type Failure = "noWebGL" | "crashed";
type Props = { children: ReactNode };
type State = { failure: Failure | null };

// three has no error class for this, only the message.
const NO_WEBGL_MESSAGE = "Error creating WebGL context";

const FAILURE_TEXT: Readonly<
  Record<Failure, { readonly title: string; readonly reason: string }>
> = {
  noWebGL: {
    title: "Your browser can’t draw the table",
    reason:
      "Gambaly is in 3D and needs WebGL, which didn’t start. Turn on hardware acceleration in your browser’s settings and restart it, update your graphics driver, or try another browser.",
  },
  crashed: {
    title: "The table stopped working",
    reason: "Something went wrong while drawing it. Reload to try again.",
  },
};

/** Keeps the page up when the canvas fails, which AssetErrorBoundary, inside it, can't catch. */
export default class CanvasErrorBoundary extends Component<Props, State> {
  override state: State = { failure: null };

  static getDerivedStateFromError(error: unknown): State {
    const isWebGLMissing =
      error instanceof Error && error.message.includes(NO_WEBGL_MESSAGE);
    return { failure: isWebGLMissing ? "noWebGL" : "crashed" };
  }

  override render() {
    if (!this.state.failure) {
      return this.props.children;
    }
    const { title, reason } = FAILURE_TEXT[this.state.failure];
    return (
      <div className="flex h-dvh items-center justify-center p-4">
        <div
          role="alert"
          className="rounded-panel border-panel bg-surface shadow-panel flex w-full max-w-sm flex-col items-center gap-3 p-6 text-center"
        >
          <h1 className="text-xl font-bold">{title}</h1>
          <p>{reason}</p>
          <Button onClick={() => window.location.reload()}>Reload</Button>
        </div>
      </div>
    );
  }
}
