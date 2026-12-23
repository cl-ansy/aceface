import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { LuLogOut, LuX } from "react-icons/lu";

import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { KeyHint } from "@/scene/blackjack/actions/ActionButtons";
import { focusBar } from "@/scene/blackjack/barFocus";
import { CountdownRing } from "@/scene/blackjack/CountdownRing";
import { rejectionText } from "@/scene/blackjack/rejectionText";
import { LEAVE_KEY } from "@/scene/blackjack/shortcuts";
import {
  canSendAtom,
  rejectionAtom,
  sendIntentAtom,
} from "@/state/blackjackAtoms";
import { phoneViewportAtom } from "@/state/phoneViewport";

/** How long a phone's Clear waits before it acts as Leave, so a double tap doesn't leave. */
export const CLEAR_GUARD_MS = 600;

/**
 * The end of a phone's strip: Clear while the bet you're placing has chips,
 * and Leave once it has none. One button, so it keeps its focus as it turns
 * from one to the other.
 */
export function ClearOrLeave({
  onClear,
  canLeave,
}: {
  /** Null with no chips to clear. */
  onClear: (() => void) | null;
  /** Whether Leave is offered. */
  canLeave: boolean;
}) {
  const sendIntent = useSetAtom(sendIntentAtom);
  const canSend = useAtomValue(canSendAtom);
  const [isGuarded, setGuarded] = useState(false);
  useEffect(() => {
    if (!isGuarded) {
      return;
    }
    const timer = setTimeout(() => setGuarded(false), CLEAR_GUARD_MS);
    return () => clearTimeout(timer);
  }, [isGuarded]);
  if (onClear === null && !canLeave) {
    return null;
  }
  function press() {
    if (onClear !== null) {
      setGuarded(true);
      onClear();
    } else if (!isGuarded) {
      sendIntent({ type: "leave" });
      focusBar();
    }
  }
  return (
    <Button
      variant="neutral"
      size="icon"
      aria-label={onClear === null ? "Leave" : "Clear"}
      className="size-11 shrink-0"
      disabled={onClear === null && !canSend}
      onClick={press}
    >
      {onClear === null ? (
        <LuLogOut aria-hidden className="size-5" />
      ) : (
        <LuX aria-hidden className="size-5" />
      )}
    </Button>
  );
}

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
      <KeyHint
        letter={LEAVE_KEY}
        className="soft-brutal:bg-white soft-brutal:text-black bg-white
          text-black text-shadow-none"
      />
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
  onClear: (() => void) | null;
  /** The bar's lesser controls, on a phone. */
  children: ReactNode;
}) {
  const isPhone = useAtomValue(phoneViewportAtom);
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
        )}
      >
        {title}
      </div>
      {canSitOut && (
        <Button
          variant="link"
          size="inline"
          className="text-on-table pointer-events-auto shrink-0"
          disabled={!canSend}
          onClick={() => sendIntent({ type: "sitOut" })}
        >
          Sit out
        </Button>
      )}
      {/* Always here, since a screen reader only reads changes to a live
          region it already knows. Over a phone's strip, which has no room. */}
      <div
        role="status"
        className="text-on-table text-sm font-semibold empty:sr-only
          max-sm:absolute max-sm:bottom-full max-sm:left-0 max-sm:pb-1
          sm:min-w-0 sm:truncate"
      >
        {rejection && (
          <span key={rejection.id}>{rejectionText(rejection)}</span>
        )}
      </div>
      <div className="pointer-events-auto ml-auto flex items-center gap-1.5">
        {children}
        {isPhone ? (
          <ClearOrLeave onClear={onClear} canLeave={canLeave} />
        ) : (
          canLeave && <LeaveLink />
        )}
      </div>
    </div>
  );
}
