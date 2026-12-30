import type { PlaybackControls } from "@/scene/common/timeline/playback";

/** How long a finished round stays on the table once its results are shown. */
export const RESULTS_HOLD_MS = 6000;

/**
 * How far apart two times for one round's end can be. Each socket moves them
 * onto the page's clock by its own quickest message, so they differ by what the
 * network does. A spin a player watches takes several times as long.
 */
const SAME_END_MS = 2000;

type RoundsView = { readonly round: unknown; readonly lastRound: unknown };

/** What differs between two games' finished rounds. */
type HeldGame<View> = {
  /** When the view's last round ended, or null when the table doesn't know. */
  endedAt(view: View): number | null;
  /** When the hold starts for results first shown at `now`. */
  holdsFrom(now: number): number;
  /** Moves what the round left off the table. `view` no longer has it. */
  clear(view: View, now: number): void;
};

type EndedRound = {
  readonly summary: unknown;
  /** Null when the table doesn't know. */
  readonly endedAt: number | null;
};

/** The round that has ended and lies on the table, or lay there until it was cleared. */
type FinishedRound = EndedRound & {
  /** When it's cleared, null once it has been. */
  readonly clearAt: number | null;
};

/** Whether two last rounds went the same. */
export function isSameSummary<Summary>(
  before: Summary | null,
  after: Summary | null,
): boolean {
  return JSON.stringify(before) === JSON.stringify(after);
}

/** Whether two views' last rounds are the same one. A view carries no round id, and a spin can repeat the one before, so when they ended tells too. */
export function isSameRound(before: EndedRound, after: EndedRound): boolean {
  return (
    isSameSummary(before.summary, after.summary) &&
    (before.endedAt === null ||
      after.endedAt === null ||
      Math.abs(after.endedAt - before.endedAt) <= SAME_END_MS)
  );
}

/**
 * Clears a finished round once its results have been held. The hold counts
 * from the first frame that shows them, so a hidden tab doesn't use it up. Only
 * a round that was over as the page joined counts from when it ended.
 */
export function createResultsHold<
  View extends RoundsView,
  Event extends { readonly type: string },
>(playback: PlaybackControls<View, Event>, game: HeldGame<View>) {
  let finishedRound: FinishedRound | null = null;
  let clearTimer: ReturnType<typeof setTimeout> | null = null;
  let isJoining = true;

  /** The view to show: the table's keeps its last round until the next one, cleared or not. */
  function shown(view: View): View {
    return finishedRound?.clearAt === null && view.lastRound !== null
      ? { ...view, lastRound: null }
      : view;
  }

  function stopTimer(): void {
    if (clearTimer !== null) {
      clearTimeout(clearTimer);
      clearTimer = null;
    }
  }

  function forget(): void {
    stopTimer();
    finishedRound = null;
  }

  function clearIfDue(now: number): void {
    const latest = playback.latest();
    if (
      latest === null ||
      finishedRound === null ||
      finishedRound.clearAt === null ||
      now < finishedRound.clearAt
    ) {
      return;
    }
    stopTimer();
    finishedRound = { ...finishedRound, clearAt: null };
    game.clear(shown(latest), now);
    playback.reshow();
  }

  /** A timer wakes the scene when the round is due, so nothing renders in between. */
  function startTimer(now: number): void {
    const clearAt = finishedRound?.clearAt ?? null;
    if (clearAt === null || clearTimer !== null) {
      return;
    }
    clearTimer = setTimeout(() => {
      clearTimer = null;
      // No frame may be coming to clear it.
      if (playback.skipsMotion()) {
        clearIfDue(clearAt);
      }
      playback.wake();
    }, clearAt - now);
  }

  /** By the timeline's clock, which setting the device's doesn't move. */
  function endedRound(view: View): EndedRound {
    const endedAt = game.endedAt(view);
    return {
      summary: view.lastRound,
      endedAt: endedAt === null ? null : playback.timelineTime(endedAt),
    };
  }

  function join(view: View, now: number): void {
    const round = endedRound(view);
    const clearAt =
      round.endedAt === null ? now : round.endedAt + RESULTS_HOLD_MS;
    finishedRound = {
      ...round,
      clearAt: clearAt > now ? clearAt : null,
    };
    startTimer(now);
  }

  return {
    shown,

    clearIfDue,

    /** Takes a view the table goes straight to, before it's laid out. */
    rest(view: View, now: number): void {
      if (
        finishedRound !== null &&
        !isSameRound(finishedRound, endedRound(view))
      ) {
        forget();
      }
      if (isJoining && view.lastRound !== null) {
        join(view, now);
      }
      isJoining = false;
    },

    /** Takes the view after each event, before it's played. The next round takes the last one with it. */
    follow({ lastRound }: View): void {
      if (lastRound === null) {
        forget();
      }
    },

    /** Starts the hold once a frame has shown the results, and waits again if the timer woke the scene early. */
    landed(now: number): void {
      const displayed = playback.displayed();
      if (
        displayed === null ||
        displayed.round !== null ||
        displayed.lastRound === null ||
        // The next round clears the table itself.
        playback.queued().some(({ event }) => event.type === "betsLocked")
      ) {
        return;
      }
      finishedRound ??= {
        ...endedRound(displayed),
        clearAt: game.holdsFrom(now) + RESULTS_HOLD_MS,
      };
      startTimer(now);
    },

    close: stopTimer,
  };
}
