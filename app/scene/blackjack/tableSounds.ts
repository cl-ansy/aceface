import type { Store } from "jotai";

import type { SoundPlayer } from "@/audio/soundPlayer";
import type { SoundName } from "@/audio/sounds";
import type { SoundCue } from "@/scene/common/timeline/moves";
import { hashSeed, seededRandom } from "@/scene/common/timeline/random";
import type { CueListener } from "@/scene/common/timeline/soundCues";
import { displayedViewAtom, yourSeatsAtom } from "@/state/tableViews";

const FULL_GAIN = 1;
const OTHER_SEATS_GAIN = 0.4;
/** How soon a sound can play again, so chips that land together make one. */
const GAP_MS = 100;
/** The rack's sounds are a rattle of many chips, up to 870 ms long. */
const RACK_GAP_MS = 600;
const RACK_SOUNDS: ReadonlySet<SoundName> = new Set([
  "chips-to-rack",
  "chips-from-rack",
]);
/** How far a sound's pitch goes either way, and how far its gain goes down. */
const PITCH_JITTER = 0.04;
const GAIN_JITTER = 0.15;
const JITTER_SEED = hashSeed("table-sounds");

type Played = { readonly at: number; readonly level: number };

/**
 * Whether the chips on the felt at a seat are yours. A player who left
 * mid-round still has chips there until it ends, whoever has the seat now.
 * The latest view can have dropped the round before its chips move, so the
 * displayed one says who left.
 */
export function areChipsYours(store: Store, seat: number): boolean {
  const departed = store.get(displayedViewAtom)?.round?.departedSeats ?? [];
  return (
    store.get(yourSeatsAtom).some((yours) => yours.seat === seat) &&
    !departed.some((left) => left === seat)
  );
}

/** Plays a table's cues, one of each sound at a time, with other seats' chips quieter than yours. */
export function createTableSounds(
  player: Pick<SoundPlayer<SoundName>, "play">,
  isYours: (seat: number) => boolean,
): CueListener {
  const random = seededRandom(JITTER_SEED);
  const lastPlayed = new Map<SoundName, Played>();

  function levelOf({ seat }: SoundCue): number {
    return seat === null || isYours(seat) ? FULL_GAIN : OTHER_SEATS_GAIN;
  }

  function isCovered(sound: SoundName, level: number, now: number): boolean {
    const last = lastPlayed.get(sound);
    const gapMs = RACK_SOUNDS.has(sound) ? RACK_GAP_MS : GAP_MS;
    return last !== undefined && now - last.at < gapMs && level <= last.level;
  }

  return (cues, now) => {
    const loudestFirst = cues
      .map((cue) => ({ sound: cue.sound, level: levelOf(cue) }))
      .toSorted((a, b) => b.level - a.level);
    for (const { sound, level } of loudestFirst) {
      if (isCovered(sound, level, now)) {
        continue;
      }
      lastPlayed.set(sound, { at: now, level });
      player.play(sound, {
        pitch: 1 + (random() * 2 - 1) * PITCH_JITTER,
        gain: level * (1 - random() * GAIN_JITTER),
      });
    }
  };
}
