import type { ReactNode } from "react";
import { Component } from "react";
import { Html } from "@react-three/drei";

import { Button } from "@/components/ui/Button";
import { clearAssetCaches } from "@/scene/common/loaders/assetCaches";

const MESSAGE_POSITION = [0, 10, 0] as const;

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
      <Html center={true} position={MESSAGE_POSITION}>
        <div className="text-bg flex w-48 flex-col items-center gap-2 text-center">
          <p>The table failed to load.</p>
          <Button onClick={this.retry}>Try again</Button>
        </div>
      </Html>
    );
  }
}
