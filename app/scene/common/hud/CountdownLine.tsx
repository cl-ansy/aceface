import { useState } from "react";
import { useAtomValue } from "jotai";

import { cn } from "@/lib/utils";
import type { Countdown } from "@/state/countSecondsLeft";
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
  countdown: Countdown<string>;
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
  secondsClassName,
}: {
  countdown: Countdown<string>;
  seconds: number;
  isMotionReduced: boolean;
  isPageVisible: boolean;
  secondsClassName?: string;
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
        // Between the side actions' feet and the keys' tops, so it covers
        // neither.
        <span
          className={cn(
            `caps text-chart bg-surface pointer-events-none absolute -top-2
            right-[env(safe-area-inset-right)] h-3.75 min-w-7 px-1.5
            text-center`,
            isYours ? "text-accent" : "text-text-muted",
            secondsClassName,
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
export function CountdownLine({
  countdown,
  seconds,
  warning,
  isYourMove,
  secondsClassName,
}: {
  countdown: Countdown<string> | null;
  /** The whole seconds left, or null while nothing counts them. */
  seconds: number | null;
  /** What a screen reader says as your time runs out, or null until then. */
  warning: string | null;
  isYourMove: boolean;
  secondsClassName?: string;
}) {
  const isMotionReduced = useAtomValue(reducedMotionAtom);
  const isPageVisible = useAtomValue(pageVisibleAtom);
  const isCounting = countdown !== null && seconds !== null;
  return (
    <>
      {/* Always here, since a screen reader only reads changes to a live
          region it already knows. */}
      <div role="status" className="sr-only">
        {warning}
      </div>
      {/* `line` is a rule along the bar, too close to `edge` to drain over. */}
      <div
        aria-hidden
        className={cn(
          "absolute inset-x-0 top-0 h-1",
          isCounting ? "bg-surface" : "bg-line",
        )}
      >
        {isCounting && (
          <TimeLeft
            countdown={countdown}
            seconds={seconds}
            isMotionReduced={isMotionReduced}
            isPageVisible={isPageVisible}
            secondsClassName={secondsClassName}
          />
        )}
        {!isCounting && isYourMove && <Line isYours />}
      </div>
    </>
  );
}
