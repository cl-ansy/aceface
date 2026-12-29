import { Suspense } from "react";
import { useAtomValue } from "jotai";

import { openTableAtom } from "@/navigation/openTable";
import Canvas from "@/scene/Canvas";
import CanvasErrorBoundary from "@/scene/CanvasErrorBoundary";
import Reflections from "@/scene/common/lighting/Reflections";
import { scene } from "@/scene/ui";

/**
 * The open table's HUD or the lobby's, over the one Canvas everything is drawn
 * in. The outer boundary catches what fails in the HUD. The inner one keeps the
 * HUD up when only the canvas fails, such as with no WebGL, and says nothing in
 * the lobby, whose list needs no canvas.
 */
export function TablePage() {
  const opened = useAtomValue(openTableAtom);
  const table = opened?.table ?? null;
  return (
    <CanvasErrorBoundary table={table}>
      {opened !== null && (
        // Keyed, or the last table would stay up while the next one's chunk loads.
        <Suspense key={opened.table ?? "lobby"} fallback={null}>
          <opened.Page />
        </Suspense>
      )}
      <CanvasErrorBoundary table={table} isSilent={table === null}>
        <Canvas>
          <Reflections />
          <scene.Out />
        </Canvas>
      </CanvasErrorBoundary>
    </CanvasErrorBoundary>
  );
}
