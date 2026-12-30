import type { ReactNode } from "react";
import { Component } from "react";

import { Button } from "@/components/ui/Button";
import {
  failureKind,
  reportFailure,
  webGLFailureReason,
} from "@/scene/canvasFailure";
import { SceneFailed } from "@/scene/common/scenes/SceneFailed";
import type { FailureKind } from "@/scene/canvasFailure";

type Props = {
  /** The open table, or null in the lobby. Another one gets a try of its own after a crash. */
  table: string | null;
  /** Whether a failure leaves nothing here, on a page that works without what this holds. */
  isSilent?: boolean;
  /** Hears of a failure, and of another try. */
  onFailedChange?: (hasFailed: boolean) => void;
  children: ReactNode;
};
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

/** Keeps the page up when what it holds fails: the canvas, or the whole game with its HUD. AssetErrorBoundary catches a failed load before it. */
export default class CanvasErrorBoundary extends Component<Props, State> {
  override state: State = { failure: null, reason: null };

  static getDerivedStateFromError(error: unknown): State {
    return { failure: failureKind(error), reason: null };
  }

  override componentDidCatch(error: unknown) {
    this.props.onFailedChange?.(true);
    const kind = failureKind(error);
    const reason = kind === "noWebGL" ? webGLFailureReason() : null;
    this.setState({ reason });
    void reportFailure(kind, error, reason);
  }

  override componentDidUpdate({ table }: Props) {
    // Another canvas would fail for want of WebGL too, and R3F keeps a failed one's root for half a second, where `invalidate` throws on it and the table doesn't start.
    if (table !== this.props.table && this.state.failure === "crashed") {
      this.props.onFailedChange?.(false);
      this.setState({ failure: null, reason: null });
    }
  }

  override render() {
    if (!this.state.failure) {
      return this.props.children;
    }
    if (this.props.isSilent === true) {
      return null;
    }
    const { title, advice } = FAILURE_TEXT[this.state.failure];
    return (
      // Clear of the bar, which stays up when only the canvas fails.
      <div className="flex h-dvh items-center pb-20">
        <div
          role="alert"
          className="bg-surface flex w-full flex-col items-center gap-3 px-4 py-6 text-center *:max-w-120"
        >
          <SceneFailed />
          <h1 className="caps text-title-phone bar:text-title">{title}</h1>
          <p>{advice}</p>
          {this.state.failure === "noWebGL" && (
            <p>
              Check if WebGL works at{" "}
              <a
                href={WEBGL_TEST_URL}
                target="_blank"
                rel="noreferrer"
                className="focus-visible:focus-ring underline underline-offset-4"
              >
                get.webgl.org
              </a>
            </p>
          )}
          {this.state.reason !== null && (
            <p className="text-text-muted text-help w-full wrap-break-word whitespace-pre-line">
              Your browser said: {this.state.reason}
            </p>
          )}
          <Button className="w-56" onClick={() => window.location.reload()}>
            Reload
          </Button>
        </div>
      </div>
    );
  }
}
