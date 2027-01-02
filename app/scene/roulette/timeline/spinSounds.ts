import type { SoundPlayer } from "@/audio/soundPlayer";
import type { SoundName } from "@/audio/sounds";
import type { SoundCue } from "@/scene/common/timeline/moves";
import { createSoundCues } from "@/scene/common/timeline/soundCues";
import {
  BALL_HOPS_MS,
  BALL_IN_POCKET_MS,
  BALL_LANDS_MS,
  HOP_MS,
} from "@/scene/roulette/timeline/timing";

type SpinCue = Omit<SoundCue, "seat"> & {
  readonly gain: number;
  readonly variation?: number;
};

/** One where the hops start, and one where each lands. */
type PerHit<Hops extends ReadonlyArray<number>> = readonly [
  number,
  ...{ [Hop in keyof Hops]: number },
];

const ROLL: SoundName = "ball-roll";
const FULL_GAIN = 1;
/** A hit's file is loudest this long after it starts, so it starts this much before the ball touches. */
const HIT_PEAK_MS = 12;
/** How loud each of the hops' hits is. */
const HOP_DECIBELS: PerHit<typeof HOP_MS> = [0, 0, -2, -5];

function gainOf(decibels: number): number {
  return 10 ** (decibels / 20);
}

function hit(
  sound: SoundName,
  touchesMs: number,
  options: Partial<Omit<SpinCue, "sound" | "atMs">> = {},
): SpinCue {
  return {
    sound,
    atMs: touchesMs - HIT_PEAK_MS,
    gain: FULL_GAIN,
    isHeardWithoutMotion: false,
    ...options,
  };
}

/** A spin's sounds, from its start. They're the same whatever the number. */
const SPIN_CUES: ReadonlyArray<SpinCue> = [
  { sound: ROLL, atMs: 0, gain: FULL_GAIN, isHeardWithoutMotion: false },
  ...HOP_DECIBELS.map((decibels, index) =>
    hit(
      "ball-hop",
      HOP_MS.slice(0, index).reduce((ms, hopMs) => ms + hopMs, BALL_HOPS_MS),
      // Each hit has a clip of its own, picked by ear.
      { gain: gainOf(decibels), variation: index },
    ),
  ),
  hit("ball-pocket", BALL_IN_POCKET_MS, { isHeardWithoutMotion: true }),
  hit("ball-settle", BALL_LANDS_MS),
];

/** Plays each spin's sounds as its motion gets to them. */
export function createSpinSounds(
  player: Pick<SoundPlayer<SoundName>, "play" | "stop">,
) {
  const cues = createSoundCues<SpinCue>((due) => {
    for (const { sound, gain, variation } of due) {
      player.play(sound, { gain, variation, isStoppable: sound === ROLL });
    }
  });
  return {
    start(spinStart: number): void {
      for (const cue of SPIN_CUES) {
        cues.add(cue, spinStart);
      }
    },
    advance: (now: number) => cues.advance(now),
    playWithoutMotion: (now: number) => cues.playWithoutMotion(now),
    /** Ends the roll and drops what's waiting. */
    stop(): void {
      cues.clear();
      player.stop(ROLL);
    },
  };
}

export type SpinSounds = ReturnType<typeof createSpinSounds>;
