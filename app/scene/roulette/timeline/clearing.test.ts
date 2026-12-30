import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SPIN_MS } from "@aceface/engine/roulette";

import type { TableMessage } from "@/connection/roulette";
import { RESULTS_HOLD_MS } from "@/scene/common/timeline/resultsHold";
import { restFrame } from "@/scene/roulette/timeline/spin";
import { messageTable } from "@/scene/roulette/timeline/testing";
import { createTimeline } from "@/scene/roulette/timeline/timeline";
import {
  BALL_LANDS_MS,
  WATCH_LANDED_MS,
} from "@/scene/roulette/timeline/timing";

const YOU = 1;
const RED_BET = { type: "setBets", bets: { red: 1000 } } as const;
const NO_BETS = { type: "setBets", bets: {} } as const;
const LONG_AGO_MS = 60_000;
const MID_SPIN_MS = 4000;

type Table = ReturnType<typeof messageTable>;

/** A page that opens at a table, which renders a frame after each wait. */
function page(open: (table: Table) => TableMessage) {
  const table = messageTable([YOU]);
  const timeline = createTimeline({ onWake: () => undefined });
  const receive = (...messages: ReadonlyArray<TableMessage>) => {
    for (const message of messages) {
      timeline.receive(message, performance.now());
    }
  };
  receive(open(table));
  return {
    table,
    timeline,
    receive,
    wait(ms: number) {
      vi.advanceTimersByTime(ms);
      timeline.advance(performance.now());
    },
    shownPocket: () => timeline.displayed()?.lastRound?.pocket ?? null,
  };
}

/** A spin that has landed on 17 this moment. */
function landed() {
  const played = page((table) => table.snapshot());
  played.receive(played.table.act(YOU, RED_BET), ...played.table.spin("17"));
  played.wait(BALL_LANDS_MS);
  return played;
}

function cleared() {
  const played = landed();
  played.wait(WATCH_LANDED_MS + RESULTS_HOLD_MS);
  return played;
}

/** A table whose ball landed on 17 this long ago, or is still to land when it's negative. */
function landedAgo(ageMs: number) {
  return page((table) => {
    table.act(YOU, RED_BET);
    table.spin("17");
    const { view } = table.snapshot();
    return {
      kind: "snapshot",
      view: { ...view, ballLandsAt: performance.now() - ageMs },
    };
  });
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "performance"],
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a finished spin", () => {
  it("stays up for the hold once the camera has left the wheel", () => {
    const { wait, shownPocket } = landed();

    wait(WATCH_LANDED_MS + RESULTS_HOLD_MS - 1);

    expect(shownPocket()).toBe("17");
  });

  it("is cleared after that", () => {
    const { shownPocket } = cleared();

    expect(shownPocket()).toBeNull();
  });

  it("holds from the first frame when there was no motion", () => {
    const { table, timeline, receive, wait, shownPocket } = page((each) =>
      each.snapshot(),
    );
    timeline.setInstant("reducedMotion", true, performance.now());
    receive(table.act(YOU, RED_BET), ...table.spin("17"));
    wait(0);

    const shown = [RESULTS_HOLD_MS - 1, 1].map((ms) => {
      wait(ms);
      return shownPocket();
    });

    expect(shown).toEqual(["17", null]);
  });

  it("leaves the ball in its pocket", () => {
    const { timeline } = cleared();

    expect(timeline.wheel(performance.now())).toEqual(restFrame("17"));
  });

  it("leaves the recent numbers up", () => {
    const { timeline } = cleared();

    expect(timeline.displayed()?.pastPockets).toEqual(["17"]);
  });

  it("isn't brought back by a window that closes with no bets", () => {
    const { table, receive, wait, shownPocket } = cleared();
    receive(table.act(YOU, RED_BET), table.act(YOU, NO_BETS), table.expire());

    wait(0);

    expect(shownPocket()).toBeNull();
  });

  it("leaves the next one its own hold", () => {
    const { table, receive, wait, shownPocket } = cleared();
    receive(table.act(YOU, RED_BET), ...table.spin("8"));
    wait(BALL_LANDS_MS);

    wait(WATCH_LANDED_MS + RESULTS_HOLD_MS - 1);

    expect(shownPocket()).toBe("8");
  });

  it("leaves no timer once the table is left", () => {
    const { timeline } = landed();
    const before = vi.getTimerCount();

    timeline.close();

    expect([before, vi.getTimerCount()]).toEqual([1, 0]);
  });
});

describe("joining a table", () => {
  it("doesn't show a spin from long ago", () => {
    const { shownPocket } = landedAgo(LONG_AGO_MS);

    expect(shownPocket()).toBeNull();
  });

  it("has the ball in the pocket of a spin from long ago", () => {
    const { timeline } = landedAgo(LONG_AGO_MS);

    expect(timeline.wheel(performance.now())).toEqual(restFrame("17"));
  });

  it("shows a spin still on the wheel until the hold after its landing", () => {
    const { wait, shownPocket } = landedAgo(MID_SPIN_MS - SPIN_MS);
    const leftMs = SPIN_MS - MID_SPIN_MS + RESULTS_HOLD_MS;

    const shown = [0, leftMs - 1, 1].map((ms) => {
      wait(ms);
      return shownPocket();
    });

    expect(shown).toEqual(["17", "17", null]);
  });
});

describe("a reconnect", () => {
  it("gives a spin that ended while the link was down its full hold", () => {
    const { table, receive, wait, shownPocket } = cleared();
    table.act(YOU, RED_BET);
    table.spin("8");
    vi.advanceTimersByTime(LONG_AGO_MS);
    receive(table.snapshot());
    wait(0);

    wait(RESULTS_HOLD_MS - 1);

    expect(shownPocket()).toBe("8");
  });

  it("doesn't bring back a spin that's been cleared", () => {
    const { table, receive, shownPocket } = cleared();

    receive(table.snapshot());

    expect(shownPocket()).toBeNull();
  });
});
