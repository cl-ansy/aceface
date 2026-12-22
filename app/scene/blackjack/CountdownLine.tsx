import { useState } from "react";
import { useAtomValue } from "jotai";

import { cn } from "@/lib/utils";
import { timeWarningText } from "@/scene/blackjack/countdown";
import type { Countdown } from "@/scene/blackjack/countdown";
import {
  countdownAtom,
  secondsLeftAtom,
  timeWarningAtom,
} from "@/state/blackjackAtoms";
import { pageVisibleAtom } from "@/state/pageVisibility";
import { reducedMotionAtom } from "@/state/reducedMotion";

/** When your line turns urgent and counts the seconds. */
const URGENT_SECONDS = 5;

/** Drains over the window as a CSS animation, so nothing renders for it. */
function DrainingLine({
  countdown: { at, lengthMs, isYours },
  isUrgent,
}: {
  countdown: Countdown;
  isUrgent: boolean;
}) {
  // Read once, since a new delay would make the animation jump.
  const [delayMs] = useState(() => at - lengthMs - Date.now());
  return (
    <div
      aria-hidden
      className={cn(
        "absolute inset-x-4 top-1 origin-left rounded-full",
        isYours
          ? "bg-text game-night:bg-accent h-1"
          : "bg-text-muted h-0.5 opacity-60",
        isUrgent && "game-night:bg-negative",
      )}
      style={{
        animation: `countdown-drain ${lengthMs}ms linear ${delayMs}ms both`,
      }}
    />
  );
}

/**
 * How long is left before the table moves on: bold when it's waiting for you,
 * faint when it's someone else. With reduced motion the seconds stand in for
 * the line.
 */
export function TimeLeft({
  countdown,
  seconds,
  isMotionReduced,
  isPageVisible,
}: {
  countdown: Countdown;
  seconds: number;
  isMotionReduced: boolean;
  isPageVisible: boolean;
}) {
  const { at, isYours } = countdown;
  const isUrgent = isYours && seconds <= URGENT_SECONDS;
  return (
    <>
      {/* Drawn afresh as you come back to the tab, since an animation falls
          behind while the computer sleeps. */}
      {!isMotionReduced && isPageVisible && (
        <DrainingLine key={at} countdown={countdown} isUrgent={isUrgent} />
      )}
      {(isUrgent || isMotionReduced) && (
        <div
          aria-hidden
          className={cn(
            `rounded-control border-control absolute top-0 left-1/2 min-w-9
            -translate-x-1/2 -translate-y-1/2 px-2 text-center`,
            isUrgent
              ? "bg-negative text-negative-text text-base font-bold"
              : "bg-surface-raised text-sm",
            !isYours && "text-text-muted",
          )}
        >
          {seconds}
        </div>
      )}
    </>
  );
}

/** The open window's countdown, along the bar's top edge and out of its flow, so it moves nothing. */
export function CountdownLine() {
  const countdown = useAtomValue(countdownAtom);
  const seconds = useAtomValue(secondsLeftAtom);
  const warning = useAtomValue(timeWarningAtom);
  const isMotionReduced = useAtomValue(reducedMotionAtom);
  const isPageVisible = useAtomValue(pageVisibleAtom);
  return (
    <div className="pointer-events-none">
      {/* Always here, since a screen reader only reads changes to a live
          region it already knows. */}
      <div role="status" className="sr-only">
        {warning && timeWarningText(warning.timer, warning.seconds)}
      </div>
      {countdown && seconds !== null && (
        <TimeLeft
          countdown={countdown}
          seconds={seconds}
          isMotionReduced={isMotionReduced}
          isPageVisible={isPageVisible}
        />
      )}
    </div>
  );
}
