import type { Atom, PrimitiveAtom, Store } from "jotai";

const MS_PER_SECOND = 1000;

/** When a screen reader hears that your time is running out. */
export const TIME_WARNING_SECONDS = 10;

/** An open window with a time limit. */
export type Countdown<Timer extends string> = {
  readonly timer: Timer;
  /** When the window ends. It can be more than its length away, until the deal lands. */
  readonly at: number;
  readonly lengthMs: number;
  /** Whether it's you the table is waiting for. */
  readonly isYours: boolean;
};

export type TimeWarning<Timer extends string> = {
  readonly timer: Timer;
  readonly seconds: number;
};

function isSameCountdown(
  before: Countdown<string> | null,
  after: Countdown<string> | null,
): boolean {
  return (
    before?.at === after?.at &&
    before?.timer === after?.timer &&
    before?.isYours === after?.isYours
  );
}

/** Counts down the window that's open in `countdown`, in whole seconds, and warns once in each that's yours. */
export function countSecondsLeft<Timer extends string>(
  store: Store,
  {
    countdown: countdownAtom,
    secondsLeft: secondsLeftAtom,
    timeWarning: timeWarningAtom,
  }: {
    readonly countdown: Atom<Countdown<Timer> | null>;
    readonly secondsLeft: PrimitiveAtom<number | null>;
    readonly timeWarning: PrimitiveAtom<TimeWarning<Timer> | null>;
  },
): () => void {
  let counted: Countdown<Timer> | null = null;
  let countingTimer: ReturnType<typeof setTimeout> | undefined;
  let warnedAt: number | null = null;
  const count = ({ timer, at, lengthMs, isYours }: Countdown<Timer>) => {
    const leftMs = Math.max(0, at - Date.now());
    const seconds = Math.ceil(Math.min(leftMs, lengthMs) / MS_PER_SECOND);
    store.set(secondsLeftAtom, seconds);
    if (
      isYours &&
      warnedAt !== at &&
      seconds > 0 &&
      seconds <= TIME_WARNING_SECONDS
    ) {
      warnedAt = at;
      store.set(timeWarningAtom, { timer, seconds });
    }
    if (seconds > 0) {
      countingTimer = setTimeout(
        () => count({ timer, at, lengthMs, isYours }),
        leftMs - (seconds - 1) * MS_PER_SECOND,
      );
    }
  };
  const followCountdown = () => {
    const countdown = store.get(countdownAtom);
    if (isSameCountdown(counted, countdown)) {
      return;
    }
    counted = countdown;
    clearTimeout(countingTimer);
    store.set(secondsLeftAtom, null);
    store.set(timeWarningAtom, null);
    if (countdown !== null) {
      count(countdown);
    }
  };
  const unsubscribe = store.sub(countdownAtom, followCountdown);
  return () => {
    unsubscribe();
    clearTimeout(countingTimer);
  };
}
