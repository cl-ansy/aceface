import { useProgress } from "@react-three/drei";

import { Progress } from "@/components/ui/Progress";
import { ui } from "@/scene/ui";

export default function LoadingProgress() {
  const { progress } = useProgress();

  return (
    <ui.In>
      <div className="absolute inset-0 flex items-center justify-center">
        <div
          className="rounded-panel border-panel bg-surface shadow-panel flex
            w-56 flex-col gap-3 p-4"
        >
          <span className="text-sm font-semibold">Setting up the table</span>
          <Progress value={progress} aria-label="Loading the table" />
        </div>
      </div>
    </ui.In>
  );
}
