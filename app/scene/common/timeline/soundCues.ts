import type { SoundCue } from "@/scene/common/timeline/moves";

/** How late a cue still plays. Past it, a stalled page would end in a burst. */
export const MAX_LATE_MS = 150;

/** How soon a sound can play again, so chips that land together make one. */
export const SOUND_GAP_MS = 100;
export const OTHER_SEATS_GAIN = 0.4;

type TimedCue = Pick<SoundCue, "atMs" | "isHeardWithoutMotion">;

/** Hears the cues that are due together, and the timeline's time. */
export type CueListener<Cue = SoundCue> = (
  cues: ReadonlyArray<Cue>,
  now: number,
) => void;

type WaitingCue<Cue> = { readonly cue: Cue; readonly due: number };

export type SoundCues<Cue> = {
  add(cue: Cue, trackStart: number): void;
  /** Hands over what's due by `now`, less what's too late to hear. */
  advance(now: number): void;
  /** Hands over the waiting cues that are heard without motion, and drops the rest. */
  playWithoutMotion(now: number): void;
  clear(): void;
};

/** The sounds of moves that have yet to get to them. */
export function createSoundCues<Cue extends TimedCue = SoundCue>(
  onCues: CueListener<Cue>,
): SoundCues<Cue> {
  let waiting: ReadonlyArray<WaitingCue<Cue>> = [];

  function tell(cues: ReadonlyArray<WaitingCue<Cue>>, now: number): void {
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
