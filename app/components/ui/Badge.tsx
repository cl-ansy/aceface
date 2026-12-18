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
        `rounded-base bg-main font-base w-min border-2 border-black px-2.5
        py-0.5 text-sm`,
        className,
      )}
    >
      {text}
    </div>
  );
}
