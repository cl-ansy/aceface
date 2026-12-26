import type { Pocket } from "@aceface/engine/roulette";

import { cn } from "@/lib/utils";
import { pocketColor } from "@/scene/roulette/pocketText";
import type { PocketColor } from "@/scene/roulette/pocketText";

const CELL_COLORS: Readonly<Record<PocketColor, string>> = {
  red: "bg-chip-5",
  black: "bg-chip-100",
  green: "bg-chip-25",
};

/** A number the ball landed on, in the wheel's own colors. */
export function PocketCell({
  pocket,
  className,
}: {
  pocket: Pocket;
  className: string;
}) {
  const color = pocketColor(pocket);
  return (
    <span
      className={cn(
        "text-text flex items-center justify-center",
        CELL_COLORS[color],
        className,
      )}
    >
      {pocket}
      <span className="sr-only"> {color}</span>
    </span>
  );
}
