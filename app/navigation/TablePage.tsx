import { Suspense } from "react";
import { useAtomValue } from "jotai";

import { openTableAtom } from "@/navigation/openTable";
import Canvas from "@/scene/Canvas";
import CanvasErrorBoundary from "@/scene/CanvasErrorBoundary";
import Reflections from "@/scene/common/lighting/Reflections";
import { scene } from "@/scene/ui";

/**
 * The open table's HUD, over the one Canvas every table is drawn in. The outer
 * boundary catches what fails in the HUD. The inner one keeps the HUD up when
 * only the canvas fails, such as with no WebGL.
 */
export function TablePage() {
  const opened = useAtomValue(openTableAtom);
  const table = opened?.table ?? null;
  return (
    <CanvasErrorBoundary table={table}>
      {opened !== null && (
        // Keyed, or the last table would stay up while the next one's chunk loads.
        <Suspense key={opened.table} fallback={null}>
          <opened.Page />
        </Suspense>
      )}
      <CanvasErrorBoundary table={table}>
        <Canvas>
          <Reflections />
          <scene.Out />
        </Canvas>
      </CanvasErrorBoundary>
    </CanvasErrorBoundary>
  );
}
