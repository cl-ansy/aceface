import type { ReactNode } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import {
  KeyHint,
  TABLE_KEY_HINT,
} from "@/scene/blackjack/actions/ActionButtons";
import { focusBar } from "@/scene/blackjack/barFocus";
import { CountdownRing } from "@/scene/blackjack/CountdownRing";
import { rejectionText } from "@/scene/blackjack/rejectionText";
import { LEAVE_KEY } from "@/scene/blackjack/shortcuts";
import {
  canSendAtom,
  rejectionAtom,
  sendIntentAtom,
} from "@/state/blackjackAtoms";

function LeaveLink() {
  const sendIntent = useSetAtom(sendIntentAtom);
  const canSend = useAtomValue(canSendAtom);
  return (
    <Button
      variant="link"
      size="inline"
      className="text-on-table shrink-0"
      aria-keyshortcuts={LEAVE_KEY}
      disabled={!canSend}
      onClick={() => {
        sendIntent({ type: "leave" });
        focusBar();
      }}
    >
      Leave
      <KeyHint letter={LEAVE_KEY} className={TABLE_KEY_HINT} />
    </Button>
  );
}

/**
 * What the round is waiting for, over the table just above the bar, with no
 * panel behind it. On a phone it shares the menu button's row, and the
 * controls the bar has no room for stand at its end.
 */
export function SeatStrip({
  title,
  isTitleShown,
  isYourMove,
  canSitOut,
  canLeave,
  onClear,
  children,
}: {
  title: string;
  /** False leaves it to screen readers. */
  isTitleShown: boolean;
  isYourMove: boolean;
  canSitOut: boolean;
  canLeave: boolean;
  /** Clears the bet you're building, on a phone. Null with none to clear. */
  onClear: (() => void) | null;
  /** Surrender, while it's offered. */
  children: ReactNode;
}) {
  const canSend = useAtomValue(canSendAtom);
  const rejection = useAtomValue(rejectionAtom);
  const sendIntent = useSetAtom(sendIntentAtom);
  return (
    // Up beside the menu button until that stands beside the bar: its 44 px
    // and the 8 px gap under it.
    <div
      className="relative flex min-h-11 items-center gap-1.5 max-md:-mt-13
        max-md:pl-13 max-sm:mx-3 sm:gap-3 sm:px-3 md:min-h-8"
    >
      <CountdownRing isYourMove={isYourMove} />
      <div
        className={cn(
          "text-on-table min-w-0 leading-5 font-bold sm:text-lg",
          !isTitleShown && "sr-only",
          rejection && "max-sm:sr-only",
        )}
      >
        {title}
      </div>
      {/* Beside the title, since Leave comes up at the strip's other end as a
          surrendered hand settles, and a double tap would land on it. */}
      {children}
      {canSitOut && (
        <Button
          variant="link"
          size="inline"
          className={cn(
            "text-on-table pointer-events-auto shrink-0",
            rejection && "max-sm:sr-only",
          )}
          disabled={!canSend}
          onClick={() => sendIntent({ type: "sitOut" })}
        >
          Sit out
        </Button>
      )}
      {/* Always here, since a screen reader only reads changes to a live
          region it already knows. On a phone it takes the title's place, since
          basic strategy's panel can stand right above the strip. */}
      <div
        role="status"
        className="text-on-table min-w-0 text-sm font-semibold empty:sr-only
          max-sm:leading-5 sm:truncate"
      >
        {rejection && (
          <span key={rejection.id}>{rejectionText(rejection)}</span>
        )}
      </div>
      <div className="pointer-events-auto ml-auto flex items-center gap-4">
        {onClear !== null && (
          <Button
            variant="link"
            size="inline"
            className="text-on-table shrink-0"
            onClick={() => {
              onClear();
              focusBar();
            }}
          >
            Clear
          </Button>
        )}
        {canLeave && <LeaveLink />}
      </div>
    </div>
  );
}
