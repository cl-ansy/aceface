import { describe, expect, it } from "vitest";

import type { SoundCue } from "@/scene/common/timeline/moves";
import {
  createSoundCues,
  MAX_LATE_MS,
} from "@/scene/common/timeline/soundCues";

const TRACK_START = 1000;
const TURN: SoundCue = {
  sound: "card-turn",
  atMs: 100,
  seat: null,
  isHeardWithoutMotion: false,
};
const LANDING: SoundCue = {
  sound: "chip-land",
  atMs: 300,
  seat: null,
  isHeardWithoutMotion: true,
};
const TURN_DUE = TRACK_START + TURN.atMs;
const LANDING_DUE = TRACK_START + LANDING.atMs;

/** A card's turn and a chip's landing waiting to sound, and the sounds of each call. */
function waitingCues() {
  const calls: Array<ReadonlyArray<string>> = [];
  const cues = createSoundCues((due) =>
    calls.push(due.map(({ sound }) => sound)),
  );
  cues.add(TURN, TRACK_START);
  cues.add(LANDING, TRACK_START);
  return { cues, calls };
}

describe("the sound cues", () => {
  it("wait for their time in the track", () => {
    const { cues, calls } = waitingCues();

    cues.advance(TURN_DUE - 1);

    expect(calls).toEqual([]);
  });

  it("play once", () => {
    const { cues, calls } = waitingCues();

    cues.advance(TURN_DUE);
    cues.advance(TURN_DUE + 1);

    expect(calls).toEqual([["card-turn"]]);
  });

  it("play together when a frame passes several", () => {
    const { cues, calls } = waitingCues();

    cues.advance(TURN_DUE + MAX_LATE_MS - 1);
    cues.add(TURN, LANDING_DUE - TURN.atMs);
    cues.advance(LANDING_DUE);

    expect(calls).toEqual([["card-turn"], ["chip-land", "card-turn"]]);
  });

  it("still play after a slow frame", () => {
    const { cues, calls } = waitingCues();

    cues.advance(TURN_DUE + MAX_LATE_MS);

    expect(calls).toEqual([["card-turn"]]);
  });

  it("are dropped when they're too late", () => {
    const { cues, calls } = waitingCues();

    cues.advance(TURN_DUE + MAX_LATE_MS + 1);
    cues.advance(TURN_DUE + MAX_LATE_MS + 2);

    expect(calls).toEqual([]);
  });

  it("play nothing once they're cleared", () => {
    const { cues, calls } = waitingCues();

    cues.clear();
    cues.advance(LANDING_DUE);

    expect(calls).toEqual([]);
  });

  it("play only those heard without motion when it is skipped", () => {
    const { cues, calls } = waitingCues();

    cues.playWithoutMotion(TRACK_START);
    cues.advance(LANDING_DUE);

    expect(calls).toEqual([["chip-land"]]);
  });
});
