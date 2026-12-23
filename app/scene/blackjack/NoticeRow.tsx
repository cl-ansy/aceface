import type { ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import type { SideAction } from "@/scene/blackjack/SeatStrip";

/** A sentence in the bar's left half and what to do about it in the right, or on a phone with the keys under it. */
export function NoticeRow({
  text,
  sideAction,
  children,
}: {
  text: ReactNode;
  /** On a phone, where it has no room above the bar. */
  sideAction: SideAction | null;
  /** The one main key. */
  children: ReactNode;
}) {
  return (
    <div
      className="bar:grid bar:grid-cols-2 bar:items-center flex flex-col gap-2"
    >
      <div className="max-bar:px-1 max-bar:pb-1 bar:pb-1.5 text-pretty">
        {text}
      </div>
      {/* Two keys don't fit the narrowest phones at full size. */}
      <div
        className="max-[22.5rem]:*:text-side grid auto-cols-fr grid-flow-col
          gap-2"
      >
        {sideAction && (
          <Button
            variant="side"
            disabled={sideAction.disabled}
            onClick={sideAction.onClick}
          >
            {sideAction.label}
          </Button>
        )}
        {children}
      </div>
    </div>
  );
}
