import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import type { NameHold } from "@/scene/blackjack/badgePlacement";
import type { Anchor } from "@/scene/blackjack/layout";
import { usePinRef } from "@/scene/blackjack/usePinned";
import type { Pins } from "@/scene/blackjack/usePinned";

/** A small label that stays over `anchor`. A name comes with what holds it on screen. */
export function Plate({
  pins,
  anchor,
  hold,
  className,
  children,
}: {
  pins: Pins;
  anchor: Anchor;
  hold?: NameHold;
  className: string;
  children: ReactNode;
}) {
  const ref = usePinRef(pins, anchor, hold);
  return (
    <div
      ref={ref}
      className={cn(
        "caps absolute top-0 left-0 px-2 pt-0.75 pb-0.5 whitespace-nowrap",
        className,
      )}
    >
      {children}
    </div>
  );
}
