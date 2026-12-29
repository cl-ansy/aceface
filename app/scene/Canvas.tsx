import { NeutralToneMapping } from "three";
import { Canvas as ThreeCanvas } from "@react-three/fiber";

import { ROOM_COLOR } from "@/lib/room";

export default function Canvas({
  children,
}: {
  readonly children: React.ReactNode;
}) {
  return (
    <div
      id="canvas-container"
      className="h-dvh w-full"
      style={{ backgroundColor: ROOM_COLOR }}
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
        <color attach="background" args={[ROOM_COLOR]} />
        {children}
      </ThreeCanvas>
    </div>
  );
}
