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

/** When your ring turns urgent and counts the seconds. */
const URGENT_SECONDS = 5;

/** How often the ring moves. It's too small for anyone to see it step, and each step repaints it. */
const STEP_MS = 250;

const RING = "size-7 shrink-0 rounded-full";

/** The ring itself, whole unless `animation` drains it. */
function Ring({
  isYours,
  isUrgent = false,
  animation,
}: {
  isYours: boolean;
  isUrgent?: boolean;
  animation?: string;
}) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      className={cn(
        "size-full -rotate-90",
        isUrgent ? "text-negative-text" : "text-white",
        !isYours && "opacity-60",
      )}
    >
      <circle
        cx="14"
        cy="14"
        r="11"
        pathLength={1}
        stroke="currentColor"
        strokeWidth={isYours ? 4 : 2}
        strokeDasharray={1}
        style={{ animation }}
      />
    </svg>
  );
}

/** Drains over the window as a CSS animation, so nothing renders for it. */
function DrainingRing({
  countdown: { at, lengthMs, isYours },
  isUrgent,
}: {
  countdown: Countdown;
  isUrgent: boolean;
}) {
  // Read once, since a new delay would make the animation jump.
  const [delayMs] = useState(() => at - lengthMs - Date.now());
  const steps = Math.ceil(lengthMs / STEP_MS);
  return (
    <Ring
      isYours={isYours}
      isUrgent={isUrgent}
      animation={`countdown-drain ${lengthMs}ms steps(${steps}) ${delayMs}ms both`}
    />
  );
}

/**
 * How long is left before the table moves on: bold when it's waiting for you,
 * faint when it's someone else, with the seconds inside for your last few.
 * With reduced motion the ring stays whole and always has the seconds.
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
    <div
      aria-hidden
      className={cn(RING, "relative", isUrgent ? "bg-negative" : "bg-black/60")}
    >
      {isMotionReduced ? (
        <Ring isYours={isYours} isUrgent={isUrgent} />
      ) : (
        // Drawn afresh as you come back to the tab, since an animation falls
        // behind while the computer sleeps.
        isPageVisible && (
          <DrainingRing key={at} countdown={countdown} isUrgent={isUrgent} />
        )
      )}
      {(isUrgent || isMotionReduced) && (
        <span
          className={cn(
            `absolute inset-0 flex items-center justify-center text-xs
            font-bold`,
            isUrgent ? "text-negative-text" : "text-white",
          )}
        >
          {seconds}
        </span>
      )}
    </div>
  );
}

/**
 * The open window's countdown, beside the bar's title. A whole ring while the
 * table waits for you with no time limit, and nothing while it isn't waiting.
 */
export function CountdownRing({ isYourMove }: { isYourMove: boolean }) {
  const countdown = useAtomValue(countdownAtom);
  const seconds = useAtomValue(secondsLeftAtom);
  const warning = useAtomValue(timeWarningAtom);
  const isMotionReduced = useAtomValue(reducedMotionAtom);
  const isPageVisible = useAtomValue(pageVisibleAtom);
  const isCounting = countdown !== null && seconds !== null;
  return (
    <>
      {/* Always here, since a screen reader only reads changes to a live
          region it already knows. */}
      <div role="status" className="sr-only">
        {warning && timeWarningText(warning.timer, warning.seconds)}
      </div>
      {isCounting && (
        <TimeLeft
          countdown={countdown}
          seconds={seconds}
          isMotionReduced={isMotionReduced}
          isPageVisible={isPageVisible}
        />
      )}
      {!isCounting && isYourMove && (
        <div aria-hidden className={cn(RING, "bg-black/60")}>
          <Ring isYours />
        </div>
      )}
    </>
  );
}
