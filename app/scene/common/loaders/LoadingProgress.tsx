import { useProgress } from "@react-three/drei";

import { Progress } from "@/components/ui/Progress";
import { ui } from "@/scene/ui";

export default function LoadingProgress() {
  const { progress } = useProgress();

  return (
    <ui.In>
      <div
        className="pointer-events-none fixed inset-0 z-10 flex items-center
          justify-center"
      >
        <Progress value={progress} className="w-40" />
      </div>
    </ui.In>
  );
}
