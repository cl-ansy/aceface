import type { ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import type { SideAction } from "@/scene/common/hud/sideAction";

/** A sentence in the bar's left half and what to do about it in the right, or on a phone with the keys under it. */
export function NoticeRow({
  text,
  sideActions,
  isFlush = false,
  children,
}: {
  text: ReactNode;
  /** What goes beside the main key: on a phone, those with no room above the bar too. */
  sideActions: ReadonlyArray<SideAction>;
  /** On a phone, level with a title that has no inset, as the lobby's hasn't. */
  isFlush?: boolean;
  /** The one main key, if there is one. */
  children?: ReactNode;
}) {
  return (
    <div
      className="bar:grid bar:grid-cols-2 bar:items-center flex flex-col gap-2"
    >
      <div
        className={cn(
          "max-bar:pb-1 bar:pb-lip text-pretty",
          !isFlush && "max-bar:px-1",
        )}
      >
        {text}
      </div>
      {/* Two keys don't fit the narrowest phones at full size. */}
      <div
        className={cn(
          "max-narrow:*:text-side grid gap-2 empty:hidden",
          // Two keys share this half from `bar`, too narrow for words at full size.
          sideActions.length > 0 && "bar:*:text-action-phone",
          // More than two in a row don't fit a phone, so they go two by two.
          sideActions.length > 1 ? "grid-cols-2" : "auto-cols-fr grid-flow-col",
          // Of three, the main one has a row of its own.
          sideActions.length === 2 && "*:last:col-span-2",
        )}
      >
        {sideActions.map((sideAction) => (
          <Button
            key={sideAction.label}
            variant="side"
            shortcut={sideAction.letter}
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
