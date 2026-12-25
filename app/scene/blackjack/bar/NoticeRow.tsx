import type { ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import type { SideAction } from "@/scene/blackjack/bar/sideActions";

/** A sentence in the bar's left half and what to do about it in the right, or on a phone with the keys under it. */
export function NoticeRow({
  text,
  sideActions,
  children,
}: {
  text: ReactNode;
  /** On a phone, where they have no room above the bar. */
  sideActions: ReadonlyArray<SideAction>;
  /** The one main key. */
  children: ReactNode;
}) {
  return (
    <div
      className="bar:grid bar:grid-cols-2 bar:items-center flex flex-col gap-2"
    >
      <div className="max-bar:px-1 max-bar:pb-1 bar:pb-lip text-pretty">
        {text}
      </div>
      {/* Two keys don't fit the narrowest phones at full size. */}
      <div
        className={cn(
          "max-narrow:*:text-side grid gap-2",
          // Three in a row don't fit a phone, so the main one goes under the others.
          sideActions.length > 1
            ? "grid-cols-2 *:last:col-span-2"
            : "auto-cols-fr grid-flow-col",
        )}
      >
        {sideActions.map((sideAction) => (
          <Button
            key={sideAction.label}
            variant="side"
            disabled={sideAction.disabled}
            onClick={sideAction.onClick}
          >
            {sideAction.label}
          </Button>
        ))}
        {children}
      </div>
    </div>
  );
}
