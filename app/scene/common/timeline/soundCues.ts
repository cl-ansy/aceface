import type { SoundCue } from "@/scene/common/timeline/moves";

/** How late a cue still plays. Past it, a stalled page would end in a burst. */
export const MAX_LATE_MS = 150;

/** Hears the cues that are due together, and the timeline's time. */
export type CueListener = (cues: ReadonlyArray<SoundCue>, now: number) => void;

type WaitingCue = { readonly cue: SoundCue; readonly due: number };

export type SoundCues = {
  add(cue: SoundCue, trackStart: number): void;
  /** Hands over what's due by `now`, less what's too late to hear. */
  advance(now: number): void;
  /** Hands over the waiting cues that are heard without motion, and drops the rest. */
  playWithoutMotion(now: number): void;
  clear(): void;
};

/** The sounds of moves that have yet to get to them. */
export function createSoundCues(onCues: CueListener): SoundCues {
  let waiting: ReadonlyArray<WaitingCue> = [];

  function tell(cues: ReadonlyArray<WaitingCue>, now: number): void {
    if (cues.length > 0) {
      onCues(
        cues.map(({ cue }) => cue),
        now,
      );
    }
  }

  return {
    add(cue, trackStart) {
      waiting = [...waiting, { cue, due: trackStart + cue.atMs }];
    },

    advance(now) {
      const due = waiting.filter((each) => each.due <= now);
      if (due.length === 0) {
        return;
      }
      waiting = waiting.filter((each) => each.due > now);
      tell(
        due.filter((each) => now - each.due <= MAX_LATE_MS),
        now,
      );
    },

    playWithoutMotion(now) {
      const heard = waiting.filter(({ cue }) => cue.isHeardWithoutMotion);
      waiting = [];
      tell(heard, now);
    },

    clear() {
      waiting = [];
    },
  };
}
