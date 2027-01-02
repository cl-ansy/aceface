import { describe, expect, it } from "vitest";

import type { SoundOptions } from "@/audio/soundPlayer";
import type { SoundName } from "@/audio/sounds";
import { createTableSounds } from "@/scene/blackjack/tableSounds";
import type { SoundCue } from "@/scene/common/timeline/moves";

const YOU = 3;
const OTHER = 5;
/** The quietest jitter leaves a sound. */
const LEAST_GAIN = 0.85;
const OTHERS_GAIN = 0.4;
const MOST_PITCH_CHANGE = 0.04;
const MANY = 200;
const SECOND_MS = 1000;

function cue(sound: SoundName, seat: number | null = null): SoundCue {
  return { sound, atMs: 0, seat, isHeardWithoutMotion: true };
}

/** A table where you hold one seat, and what its sounds played. */
function table() {
  const played: Array<
    { sound: SoundName } & Required<Pick<SoundOptions, "gain" | "pitch">>
  > = [];
  const onCues = createTableSounds(
    {
      play: (sound, { gain = 1, pitch = 1 } = {}) =>
        played.push({ sound, gain, pitch }),
    },
    (seat) => seat === YOU,
  );
  return { played, onCues };
}

/** The gains of a cue played many times, a second apart. */
function gainsOf(each: SoundCue): ReadonlyArray<number> {
  const { played, onCues } = table();
  for (let time = 0; time < MANY; time += 1) {
    onCues([each], time * SECOND_MS);
  }
  return played.map(({ gain }) => gain);
}

describe("the table's sounds", () => {
  it("play once for ten chips that land together", () => {
    const { played, onCues } = table();

    onCues(
      Array.from({ length: 10 }, () => cue("chip-land", YOU)),
      0,
    );

    expect(played).toHaveLength(1);
  });

  it("play once for chips into the rack 300 ms apart", () => {
    const { played, onCues } = table();

    onCues([cue("chips-to-rack", YOU)], 0);
    onCues([cue("chips-to-rack", YOU)], 300);

    expect(played).toHaveLength(1);
  });

  it("play four times for seven bets lost 300 ms apart", () => {
    const { played, onCues } = table();

    for (let bet = 0; bet < 7; bet += 1) {
      onCues([cue("chips-to-rack", OTHER)], bet * 300);
    }

    expect(played).toHaveLength(4);
  });

  it("play one of each name in a frame", () => {
    const { played, onCues } = table();

    onCues([cue("chip-land", YOU), cue("card-draw")], 0);

    expect(played.map(({ sound }) => sound)).toEqual([
      "chip-land",
      "card-draw",
    ]);
  });

  it("play your chips over another seat's just before", () => {
    const { played, onCues } = table();

    onCues([cue("chip-land", OTHER)], 0);
    onCues([cue("chip-land", YOU)], 50);

    expect(played.map(({ gain }) => gain > OTHERS_GAIN)).toEqual([false, true]);
  });

  it("leave out another seat's chips just after yours", () => {
    const { played, onCues } = table();

    onCues([cue("chip-land", YOU)], 0);
    onCues([cue("chip-land", OTHER)], 50);

    expect(played).toHaveLength(1);
  });

  it("play yours of two seats' chips that land together", () => {
    const { played, onCues } = table();

    onCues([cue("chip-land", OTHER), cue("chip-land", YOU)], 0);

    expect(played.map(({ gain }) => gain > OTHERS_GAIN)).toEqual([true]);
  });

  it("play another seat's chips at 0.4 or a little under", () => {
    const gains = gainsOf(cue("chip-land", OTHER));

    expect([
      Math.min(...gains) >= OTHERS_GAIN * LEAST_GAIN,
      Math.max(...gains) <= OTHERS_GAIN,
    ]).toEqual([true, true]);
  });

  it("play cards in full or a little under", () => {
    const gains = gainsOf(cue("card-draw"));

    expect([
      Math.min(...gains) >= LEAST_GAIN,
      Math.max(...gains) <= 1,
      Math.max(...gains) > OTHERS_GAIN,
    ]).toEqual([true, true, true]);
  });

  it("vary in pitch, by 4% at most", () => {
    const { played, onCues } = table();

    for (let time = 0; time < MANY; time += 1) {
      onCues([cue("card-draw")], time * SECOND_MS);
    }

    const changes = played.map(({ pitch }) => Math.abs(pitch - 1));
    expect([
      new Set(changes).size > 1,
      Math.max(...changes) <= MOST_PITCH_CHANGE,
    ]).toEqual([true, true]);
  });
});
