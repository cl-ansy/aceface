import { NeutralToneMapping } from "three";
import { Canvas as ThreeCanvas } from "@react-three/fiber";

export default function Canvas({ children }: { children: React.ReactNode }) {
  return (
    <div id="canvas-container" className="h-screen w-screen">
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
        {children}
      </ThreeCanvas>
    </div>
  );
}
