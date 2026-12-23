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

/** When your line starts to count the seconds. */
const LAST_SECONDS = 5;

/** The line itself, whole unless `animation` drains it. */
function Line({
  isYours,
  animation,
}: {
  isYours: boolean;
  animation?: string;
}) {
  return (
    <div
      className={cn("h-full origin-left", isYours ? "bg-accent" : "bg-edge")}
      style={{ animation }}
    />
  );
}

/** Drains over the window as a CSS animation, so nothing renders for it. */
function DrainingLine({
  countdown: { at, lengthMs, isYours },
}: {
  countdown: Countdown;
}) {
  // Read once, since a new delay would make the animation jump.
  const [delayMs] = useState(() => at - lengthMs - Date.now());
  return (
    <Line
      isYours={isYours}
      animation={`countdown-drain ${lengthMs}ms linear ${delayMs}ms both`}
    />
  );
}

/**
 * How long is left before the table moves on: brass when it's waiting for you,
 * grey when it's someone else, with the seconds at its end for your last few.
 * With reduced motion the line stays whole and always has the seconds.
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
  return (
    <>
      {isMotionReduced ? (
        <Line isYours={isYours} />
      ) : (
        // Drawn afresh as you come back to the tab, since an animation falls
        // behind while the computer sleeps.
        isPageVisible && <DrainingLine key={at} countdown={countdown} />
      )}
      {(isMotionReduced || (isYours && seconds <= LAST_SECONDS)) && (
        <span
          className={cn(
            `caps text-heading bg-surface absolute right-0 bottom-full min-w-9
            px-2 pt-1 text-center`,
            isYours ? "text-accent" : "text-text-muted",
          )}
        >
          {seconds}
        </span>
      )}
    </>
  );
}

/**
 * The open window's countdown, along the top of the bar. A whole line while
 * the table waits for you with no time limit, and an empty one while it isn't
 * waiting.
 */
export function CountdownLine({ isYourMove }: { isYourMove: boolean }) {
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
      <div aria-hidden className="bg-line absolute inset-x-0 top-0 h-1">
        {isCounting && (
          <TimeLeft
            countdown={countdown}
            seconds={seconds}
            isMotionReduced={isMotionReduced}
            isPageVisible={isPageVisible}
          />
        )}
        {!isCounting && isYourMove && <Line isYours />}
      </div>
    </>
  );
}
