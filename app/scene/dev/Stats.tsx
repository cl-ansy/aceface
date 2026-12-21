import { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";

import { ui } from "@/scene/ui";

const STATS_INTERVAL_MS = 500;

/** Renders every frame and reports frame rate, triangles and draw calls over the HUD. */
export default function Stats() {
  const [stats, setStats] = useState({ fps: 0, triangles: 0, calls: 0 });
  const sample = useRef({ start: 0, frames: 0 });
  const requestFrame = useThree((state) => state.invalidate);
  // Switched on over an idle table, the demand frameloop has no frame coming to start this one.
  useEffect(() => {
    requestFrame();
  }, [requestFrame]);
  useFrame(({ gl, invalidate }) => {
    invalidate();
    const now = performance.now();
    if (sample.current.start === 0) {
      sample.current.start = now;
      return;
    }
    sample.current.frames += 1;
    const elapsed = now - sample.current.start;
    if (elapsed >= STATS_INTERVAL_MS) {
      setStats({
        fps: Math.round((sample.current.frames * 1000) / elapsed),
        triangles: gl.info.render.triangles,
        calls: gl.info.render.calls,
      });
      sample.current = { start: now, frames: 0 };
    }
  });
  return (
    <ui.In>
      <div
        className="rounded-control bg-surface text-text absolute top-1/3 left-0
          px-3 py-2 font-mono text-sm"
      >
        <div>{stats.fps} fps</div>
        <div>{stats.triangles.toLocaleString()} triangles</div>
        <div>{stats.calls} draw calls</div>
      </div>
    </ui.In>
  );
}
