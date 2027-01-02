import { describe, expect, it } from "vitest";

import type { Pocket } from "@aceface/engine/roulette";

import type { SoundName } from "@/audio/sounds";
import type { TableMessage } from "@/connection/roulette";
import { createSpinSounds } from "@/scene/roulette/timeline/spinSounds";
import { messageTable } from "@/scene/roulette/timeline/testing";
import { createTimeline } from "@/scene/roulette/timeline/timeline";
import {
  BALL_HOPS_MS,
  BALL_IN_POCKET_MS,
  BALL_LANDS_MS,
  WHEEL_STOPS_MS,
} from "@/scene/roulette/timeline/timing";

const YOU = 1;
const START_MS = 5000;
const FRAME_MS = 1;
const MID_ROLL_MS = 3000;
const SECOND_SPIN_MS = 1000;
/** How long a hit's file takes to get to its loudest. */
const PEAK_MS = 12;
const RED_BET = { type: "setBets", bets: { red: 1000 } } as const;

type Heard = {
  readonly sound: SoundName | "stop";
  readonly at: number;
  readonly gain: number;
  readonly variation?: number | undefined;
};

/** A table that plays a frame every millisecond, and what it's heard to play and stop, from START_MS. */
function soundingTable() {
  const table = messageTable([YOU]);
  const heard: Array<Heard> = [];
  let now = START_MS;
  let isRolling = false;
  const timeline = createTimeline({
    onWake: () => undefined,
    sounds: createSpinSounds({
      play(sound, { gain = 1, variation } = {}) {
        isRolling ||= sound === "ball-roll";
        heard.push({ sound, at: now - START_MS, gain, variation });
      },
      stop() {
        if (isRolling) {
          isRolling = false;
          heard.push({ sound: "stop", at: now - START_MS, gain: 0 });
        }
      },
    }),
  });
  const receive = (...messages: ReadonlyArray<TableMessage>) => {
    for (const message of messages) {
      timeline.receive(message, now);
    }
  };
  receive(table.snapshot());
  timeline.advance(now);
  return {
    timeline,
    reconnect: () => receive(table.snapshot()),
    spin: (pocket: Pocket) =>
      receive(table.act(YOU, RED_BET), ...table.spin(pocket)),
    playTo(elapsedMs: number) {
      while (now < START_MS + elapsedMs) {
        now += FRAME_MS;
        timeline.advance(now);
      }
    },
    now: () => now,
    heard: () => heard,
    names: () => heard.map(({ sound }) => sound),
  };
}

type Table = ReturnType<typeof soundingTable>;

describe("a spin's sounds", () => {
  it("come as the ball rolls, hops, drops in its pocket and lies still", () => {
    const { spin, playTo, heard } = soundingTable();
    spin("17");

    playTo(WHEEL_STOPS_MS);

    expect(
      heard().map(({ sound, at }) => [
        sound,
        sound === "ball-roll" ? at : at + PEAK_MS,
      ]),
    ).toEqual([
      ["ball-roll", FRAME_MS],
      ["ball-hop", BALL_HOPS_MS],
      ["ball-hop", 6800],
      ["ball-hop", 7250],
      ["ball-hop", 7600],
      ["ball-pocket", BALL_IN_POCKET_MS],
      ["ball-settle", BALL_LANDS_MS],
    ]);
  });

  it("get quieter with the last hops", () => {
    const { spin, playTo, heard } = soundingTable();
    spin("17");

    playTo(WHEEL_STOPS_MS);

    expect(
      heard()
        .filter(({ sound }) => sound === "ball-hop")
        .map(({ gain }) => Math.round(20 * Math.log10(gain))),
    ).toEqual([0, 0, -2, -5]);
  });

  it("have each hop's own clip in order, after a spin that was cut short too", () => {
    const { timeline, spin, playTo, now, heard } = soundingTable();
    spin("17");
    playTo(BALL_HOPS_MS);
    timeline.setInstant("hidden", true, now());
    timeline.setInstant("hidden", false, now());
    spin("8");

    playTo(BALL_HOPS_MS + WHEEL_STOPS_MS);

    expect(
      heard()
        .filter(({ sound }) => sound === "ball-hop")
        .map(({ variation }) => variation),
    ).toEqual([0, 0, 1, 2, 3]);
  });

  it("are the same whatever the number", () => {
    const [zero, seventeen] = (["0", "17"] as const).map((pocket) => {
      const { spin, playTo, heard } = soundingTable();
      spin(pocket);
      playTo(WHEEL_STOPS_MS);
      return heard();
    });

    expect(zero).toEqual(seventeen);
  });

  it("wait for the wheel to stop when a second spin comes early", () => {
    const { spin, playTo, heard } = soundingTable();
    spin("17");
    playTo(SECOND_SPIN_MS);
    spin("8");

    playTo(WHEEL_STOPS_MS + BALL_LANDS_MS);

    expect(
      heard()
        .filter(({ sound }) => sound === "ball-roll")
        .map(({ at }) => at),
    ).toEqual([FRAME_MS, WHEEL_STOPS_MS]);
  });
});

describe("a spin that's cut short", () => {
  it.each<[string, (table: Table) => void]>([
    [
      "the tab is hidden",
      ({ timeline, now }) => timeline.setInstant("hidden", true, now()),
    ],
    [
      "the scene goes",
      ({ timeline, now }) => timeline.setInstant("noScene", true, now()),
    ],
    [
      "motion is turned off",
      ({ timeline, now }) => timeline.setInstant("reducedMotion", true, now()),
    ],
    ["the page reconnects", ({ reconnect }) => reconnect()],
    ["the table is left", ({ timeline }) => timeline.close()],
  ])("stops the roll and drops the hits when %s", (_, cut) => {
    const table = soundingTable();
    table.spin("17");
    table.playTo(MID_ROLL_MS);

    cut(table);
    table.playTo(WHEEL_STOPS_MS);

    expect(table.heard().slice(1)).toEqual([
      { sound: "stop", at: MID_ROLL_MS, gain: 0 },
    ]);
  });
});

describe("a spin that skips its motion", () => {
  it("has only the ball's landing with reduced motion, as it arrives", () => {
    const { timeline, spin, playTo, heard } = soundingTable();
    timeline.setInstant("reducedMotion", true, START_MS);

    spin("17");
    playTo(WHEEL_STOPS_MS);

    expect(heard()).toEqual([{ sound: "ball-pocket", at: 0, gain: 1 }]);
  });

  it.each(["hidden", "noScene"] as const)(
    "is silent when it's %s",
    (reason) => {
      const { timeline, spin, playTo, names } = soundingTable();
      timeline.setInstant("reducedMotion", true, START_MS);
      timeline.setInstant(reason, true, START_MS);

      spin("17");
      playTo(WHEEL_STOPS_MS);

      expect(names()).toEqual([]);
    },
  );
});
