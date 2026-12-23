import { useProgress } from "@react-three/drei";

import { Progress } from "@/components/ui/Progress";
import { ui } from "@/scene/ui";

export default function LoadingProgress() {
  const { progress } = useProgress();

  return (
    <ui.In>
      <div
        className="bg-surface absolute inset-x-0 top-1/2 flex -translate-y-1/2
          flex-col items-center gap-3 p-4"
      >
        <span className="caps text-state">Setting up the table</span>
        <Progress
          value={progress}
          aria-label="Loading the table"
          className="w-56"
        />
      </div>
    </ui.In>
  );
}
