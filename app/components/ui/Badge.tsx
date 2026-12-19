import type { ClassValue } from "clsx";

import { cn } from "@/lib/utils";

export default function Badge({
  className,
  text,
}: {
  className?: ClassValue;
  text: string;
}) {
  return (
    <div
      className={cn(
        `rounded-control border-control bg-surface-raised w-fit px-2.5 py-0.5
        text-sm font-semibold whitespace-nowrap`,
        className,
      )}
    >
      {text}
    </div>
  );
}
