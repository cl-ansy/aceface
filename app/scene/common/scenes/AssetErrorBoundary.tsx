import type { ReactNode } from "react";
import { Component } from "react";

import { Button } from "@/components/ui/Button";
import { reportFailure } from "@/scene/canvasFailure";
import { clearAssetCaches } from "@/scene/common/loaders/assetCaches";
import { SceneFailed } from "@/scene/common/scenes/SceneFailed";
import { ui } from "@/scene/ui";

type Props = { children: ReactNode };
type State = { failed: boolean };

// Without this, a failed fetch of any card or the model unmounts the whole
// canvas, and the cached failure keeps it down until a reload.
export default class AssetErrorBoundary extends Component<Props, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    void reportFailure("crashed", error, null);
  }

  retry = () => {
    clearAssetCaches();
    this.setState({ failed: false });
  };

  override render() {
    if (!this.state.failed) {
      return this.props.children;
    }
    return (
      <ui.In>
        <div className="bg-surface pointer-events-auto absolute inset-x-0 top-1/2 flex -translate-y-1/2 flex-col items-center gap-3 p-4">
          <SceneFailed />
          <p className="text-body-large">The table failed to load.</p>
          <Button className="w-56" onClick={this.retry}>
            Try again
          </Button>
        </div>
      </ui.In>
    );
  }
}
