import { useAtomValue } from "jotai";

import { Progress } from "@/components/ui/Progress";
import { loadingPercentageAtom } from "@/scene/common/loaders/loadingProgress";
import { ui } from "@/scene/ui";

export default function LoadingProgress({
  what = "table",
}: {
  readonly what?: "table" | "lobby";
}) {
  const percentage = useAtomValue(loadingPercentageAtom);

  return (
    <ui.In>
      <div
        className="bg-surface absolute inset-x-0 top-1/2 flex -translate-y-1/2
          flex-col items-center gap-3 p-4"
      >
        <span className="caps text-state">Setting up the {what}</span>
        <Progress
          value={percentage}
          aria-label={`Loading the ${what}`}
          className="w-56"
        />
      </div>
    </ui.In>
  );
}
