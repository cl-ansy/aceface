import type { ReactNode } from "react";
import { Component } from "react";

import { Button } from "@/components/ui/Button";
import { clearAssetCaches } from "@/scene/common/loaders/assetCaches";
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
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="rounded-panel border-panel bg-surface shadow-panel pointer-events-auto flex w-56 flex-col items-center gap-3 p-4 text-center">
            <p>The table failed to load.</p>
            <Button onClick={this.retry}>Try again</Button>
          </div>
        </div>
      </ui.In>
    );
  }
}
