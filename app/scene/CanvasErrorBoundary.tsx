import type { ReactNode } from "react";
import { Component } from "react";

import { Button } from "@/components/ui/Button";
import {
  failureKind,
  reportFailure,
  webGLFailureReason,
} from "@/scene/canvasFailure";
import type { FailureKind } from "@/scene/canvasFailure";

type Props = { children: ReactNode };
type State = {
  failure: FailureKind | null;
  /** What the browser said of it. */
  reason: string | null;
};

// The site's front page tests only WebGL 1, and three needs 2.
const WEBGL_TEST_URL = "https://get.webgl.org/webgl2/";

const FAILURE_TEXT: Readonly<
  Record<FailureKind, { readonly title: string; readonly advice: string }>
> = {
  noWebGL: {
    title: "Your browser can’t draw the table",
    advice:
      "Gambaly is in 3D and needs WebGL, which didn’t start. Restart your browser, check that it’s up to date and that hardware acceleration is on, update your graphics driver, or try another browser.",
  },
  crashed: {
    title: "The table stopped working",
    advice: "Something went wrong while drawing it. Reload to try again.",
  },
};

/** Keeps the page up when the canvas fails, which AssetErrorBoundary, inside it, can't catch. */
export default class CanvasErrorBoundary extends Component<Props, State> {
  override state: State = { failure: null, reason: null };

  static getDerivedStateFromError(error: unknown): State {
    return { failure: failureKind(error), reason: null };
  }

  override componentDidCatch(error: unknown) {
    const kind = failureKind(error);
    const reason = kind === "noWebGL" ? webGLFailureReason() : null;
    this.setState({ reason });
    void reportFailure(kind, error, reason);
  }

  override render() {
    if (!this.state.failure) {
      return this.props.children;
    }
    const { title, advice } = FAILURE_TEXT[this.state.failure];
    return (
      <div className="flex h-dvh items-center justify-center p-4">
        <div
          role="alert"
          className="rounded-panel border-panel bg-surface shadow-panel flex w-full max-w-sm flex-col items-center gap-3 p-6 text-center"
        >
          <h1 className="text-xl font-bold">{title}</h1>
          <p>{advice}</p>
          {this.state.failure === "noWebGL" && (
            <p>
              Check if WebGL works at{" "}
              <a
                href={WEBGL_TEST_URL}
                target="_blank"
                rel="noreferrer"
                className="focus-visible:focus-ring rounded-control underline underline-offset-4"
              >
                get.webgl.org
              </a>
            </p>
          )}
          {this.state.reason !== null && (
            <p className="text-text-muted w-full text-sm wrap-break-word whitespace-pre-line">
              Your browser said: {this.state.reason}
            </p>
          )}
          <Button onClick={() => window.location.reload()}>Reload</Button>
        </div>
      </div>
    );
  }
}
