import { NeutralToneMapping } from "three";
import { Canvas as ThreeCanvas } from "@react-three/fiber";

import { ROOM_COLOR } from "@/scene/common/meshes/Floor";

export default function Canvas({
  background = ROOM_COLOR,
  children,
}: {
  /** What shows until there's a scene, and past a table's own floor. */
  readonly background?: string;
  readonly children: React.ReactNode;
}) {
  return (
    <div
      id="canvas-container"
      className="h-dvh w-full"
      style={{ backgroundColor: background }}
    >
      <ThreeCanvas
        frameloop="demand"
        // R3F's default, PCFSoftShadowMap, is gone from three r187, which
        // swaps in PCFShadowMap and warns on every render.
        shadows="percentage"
        dpr={[1, 2]}
        gl={{
          sortObjects: false,
          antialias: true,
          toneMapping: NeutralToneMapping,
        }}
      >
        {/* Here and not in a scene, since two that overlap would put each other's back. */}
        <color attach="background" args={[background]} />
        {children}
      </ThreeCanvas>
    </div>
  );
}
