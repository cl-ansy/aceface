import { describe, expect, it } from "vitest";

import type { Pocket, SeatNumber } from "@aceface/engine/roulette";

import type { TableMessage } from "@/connection/roulette";
import { restFrame } from "@/scene/roulette/timeline/spin";
import { messageTable, SILENT_SPIN } from "@/scene/roulette/timeline/testing";
import { createTimeline } from "@/scene/roulette/timeline/timeline";
import {
  BALL_LANDS_MS,
  WHEEL_STOPS_MS,
} from "@/scene/roulette/timeline/timing";

const YOU = 1;
const OTHER = 2;
const BET_CENTS = 1000;
const START_MS = 5000;
const EARLY_MS = 1000;
const RED_BET = { type: "setBets", bets: { red: BET_CENTS } } as const;

/** A timeline at a table, with the messages played at given times. */
function playedTable(seats: ReadonlyArray<SeatNumber> = [YOU]) {
  const table = messageTable(seats);
  const errors: Array<unknown> = [];
  const timeline = createTimeline({
    onWake: () => undefined,
    sounds: SILENT_SPIN,
    onError: (error) => errors.push(error),
  });
  timeline.receive(table.snapshot(), 0);

  function receive(messages: ReadonlyArray<TableMessage>, now: number) {
    for (const message of messages) {
      timeline.receive(message, now);
    }
  }

  return {
    table,
    timeline,
    errors,
    receive,
    /** Bets on red and spins to `pocket`. */
    spin(pocket: Pocket, now: number) {
      receive([table.act(YOU, RED_BET), ...table.spin(pocket)], now);
    },
    shownPocket: () => timeline.displayed()?.lastRound?.pocket ?? null,
  };
}

describe("a spin", () => {
  it("keeps the number out of the displayed view until the ball lands", () => {
    const { spin, timeline } = playedTable();
    spin("17", START_MS);

    timeline.advance(START_MS + BALL_LANDS_MS - 1);

    expect(timeline.displayed()).toMatchObject({
      round: { pocket: null },
      lastRound: null,
    });
  });

  it("shows the number when the ball lands", () => {
    const { spin, timeline, shownPocket } = playedTable();
    spin("17", START_MS);

    timeline.advance(START_MS + BALL_LANDS_MS);

    expect(shownPocket()).toBe("17");
  });

  it("keeps the frames coming until the wheel stops", () => {
    const { spin, timeline } = playedTable();
    spin("17", START_MS);

    const playing = [BALL_LANDS_MS, WHEEL_STOPS_MS - 1, WHEEL_STOPS_MS].map(
      (elapsedMs) => timeline.advance(START_MS + elapsedMs),
    );

    expect(playing).toEqual([true, true, false]);
  });

  it("leaves the wheel resting on the number", () => {
    const { spin, timeline } = playedTable();
    spin("17", START_MS);

    timeline.advance(START_MS + WHEEL_STOPS_MS);

    expect(timeline.wheel(START_MS + WHEEL_STOPS_MS)).toEqual(restFrame("17"));
  });

  it("holds back someone else's bet until the ball lands", () => {
    const { table, spin, timeline, receive } = playedTable([YOU, OTHER]);
    spin("17", START_MS);
    receive([table.act(OTHER, RED_BET)], START_MS + EARLY_MS);

    const shownBets = [BALL_LANDS_MS - 1, BALL_LANDS_MS].map((elapsedMs) => {
      timeline.advance(START_MS + elapsedMs);
      return timeline.displayed()?.seats[OTHER]?.bets;
    });

    expect(shownBets).toEqual([{}, RED_BET.bets]);
  });
});

describe("a second spin that comes early", () => {
  it("waits for the wheel to stop", () => {
    const { spin, timeline } = playedTable();
    spin("17", START_MS);
    spin("8", START_MS + EARLY_MS);

    timeline.advance(START_MS + WHEEL_STOPS_MS - 1);
    const roundBefore = timeline.displayed()?.round;
    timeline.advance(START_MS + WHEEL_STOPS_MS);

    expect([roundBefore, timeline.displayed()?.round]).toEqual([
      null,
      { pocket: null },
    ]);
  });

  it("plays whole", () => {
    const { spin, timeline, shownPocket } = playedTable();
    spin("17", START_MS);
    spin("8", START_MS + EARLY_MS);

    const landsAt = START_MS + WHEEL_STOPS_MS + BALL_LANDS_MS;
    const shown = [landsAt - 1, landsAt].map((now) => {
      timeline.advance(now);
      return shownPocket();
    });

    expect(shown).toEqual([null, "8"]);
  });

  it("lands with the first once a third update comes", () => {
    const { table, spin, receive, shownPocket } = playedTable();
    spin("17", START_MS);
    spin("8", START_MS + EARLY_MS);

    receive([table.act(YOU, RED_BET)], START_MS + 2 * EARLY_MS);

    expect(shownPocket()).toBe("8");
  });
});

describe("a table that goes straight to rest", () => {
  it("rests at the number for a snapshot in the middle of a spin", () => {
    const { table, spin, timeline, receive } = playedTable();
    spin("17", START_MS);
    receive([table.snapshot()], START_MS + EARLY_MS);

    expect(timeline.wheel(START_MS + EARLY_MS)).toEqual(restFrame("17"));
  });

  it("shows the number of a snapshot in the middle of a spin", () => {
    const { table, spin, receive, shownPocket } = playedTable();
    spin("17", START_MS);

    receive([table.snapshot()], START_MS + EARLY_MS);

    expect(shownPocket()).toBe("17");
  });

  it("rests at the number with reduced motion", () => {
    const { spin, timeline } = playedTable();
    timeline.setInstant("reducedMotion", true, START_MS);
    spin("17", START_MS);

    expect(timeline.wheel(START_MS)).toEqual(restFrame("17"));
  });

  it("lands a spin when the tab is hidden", () => {
    const { spin, timeline, shownPocket } = playedTable();
    spin("17", START_MS);

    timeline.setInstant("hidden", true, START_MS + EARLY_MS);

    expect(shownPocket()).toBe("17");
  });

  it("stops the wheel when the tab is hidden after the ball has landed", () => {
    const { spin, timeline } = playedTable();
    spin("17", START_MS);
    timeline.advance(START_MS + BALL_LANDS_MS);

    timeline.setInstant("hidden", true, START_MS + BALL_LANDS_MS);

    expect(timeline.wheel(START_MS + BALL_LANDS_MS)).toEqual(restFrame("17"));
  });
});

describe("a window that closes with no bets", () => {
  it("moves nothing", () => {
    const { table, timeline, receive } = playedTable([YOU, OTHER]);
    receive(
      [
        table.act(YOU, RED_BET),
        table.act(YOU, { type: "setBets", bets: {} }),
        table.expire(),
      ],
      START_MS,
    );

    expect([timeline.advance(START_MS), timeline.wheel(START_MS).ball]).toEqual(
      [false, null],
    );
  });
});

it("plays every message without an error", () => {
  const { spin, errors, timeline } = playedTable();
  spin("17", START_MS);
  timeline.advance(START_MS + WHEEL_STOPS_MS);

  expect(errors).toEqual([]);
});
