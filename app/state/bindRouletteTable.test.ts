import { createStore } from "jotai";
import { describe, expect, it, vi } from "vitest";

import type { PlayerAction, TableView } from "@aceface/engine/roulette";

import type { RouletteTypes } from "@/connection/roulette";
import { fakeConnection } from "@/connection/testing/fakeConnection";
import { RESULTS_HOLD_MS } from "@/scene/common/timeline/resultsHold";
import { betListAtom } from "@/scene/roulette/hud/betList";
import { layoutChipsAtom } from "@/scene/roulette/pieces/layoutChips";
import { messageTable, SILENT_SPIN } from "@/scene/roulette/timeline/testing";
import { createTimeline } from "@/scene/roulette/timeline/timeline";
import {
  BALL_LANDS_MS,
  WATCH_LANDED_MS,
  WHEEL_STOPS_MS,
} from "@/scene/roulette/timeline/timing";
import { bindRouletteTable, rouletteBinding } from "@/state/bindRouletteTable";
import { isBrokeAtom } from "@/state/debt";
import { caughtUpAtom } from "@/state/game";
import {
  displayedRouletteViewAtom,
  isWatchingWheelAtom,
  isWheelInViewAtom,
  lastSpinAtom,
  pastPocketsAtom,
  ROULETTE_GAME_ATOMS,
  switchViewAtom,
} from "@/state/rouletteAtoms";
import { layoutBetsAtom, placeChipAtom, spinAtom } from "@/state/rouletteBets";
import { NO_ROULETTE_STATS, rouletteStatsAtom } from "@/state/rouletteStats";
import { canSendAtom, sentMessageAtom } from "@/state/sending";
import { announcementAtom } from "@/state/table";
import {
  BET_CENTS,
  rouletteTable,
  sharedRoulette as serverRoulette,
  watchedRoulette,
} from "@/state/testing/rouletteTable";
import { fakeClock } from "@/state/testing/sharedTable";
import { balanceCentsAtom } from "@/state/wallet";

type Table = Awaited<ReturnType<typeof rouletteTable>>;

const YOU = 1;
const OTHER = 2;
const RED = { type: "setBets", bets: { red: BET_CENTS } } as const;
const STEP_MS = 100;
const LATER_MS = 1000;

fakeClock();

/** Everything on the page that a result changes. */
function shown({ store }: Table) {
  return {
    pocket: store.get(displayedRouletteViewAtom)?.lastRound?.pocket ?? null,
    balanceCents: store.get(balanceCentsAtom),
    past: store.get(pastPocketsAtom),
    announced: store.get(announcementAtom)?.text ?? null,
    isCaughtUp: store.get(caughtUpAtom),
  };
}

describe("a spin on a local table", () => {
  it("shows nothing of the result from the lock until the ball lands", async () => {
    const table = await rouletteTable();
    await table.betOnRed();
    await table.startSpin("32");
    const atLock = shown(table);

    const seen = [shown(table)];
    for (let ms = 0; ms < BALL_LANDS_MS - STEP_MS; ms += STEP_MS) {
      await table.wait(STEP_MS);
      seen.push(shown(table));
    }

    expect(new Set(seen.map((each) => JSON.stringify(each)))).toEqual(
      new Set([JSON.stringify(atLock)]),
    );
  });

  it("has nothing of the last number up while the ball rolls", async () => {
    const table = await rouletteTable();
    const before = shown(table);
    await table.betOnRed();
    await table.startSpin("32");

    expect(shown(table)).toEqual({
      ...before,
      balanceCents: (before.balanceCents ?? 0) - BET_CENTS,
      isCaughtUp: false,
    });
  });

  it("keeps your bets on screen as they were until the ball lands", async () => {
    const table = await rouletteTable();
    const { store } = table;
    const seen: Array<string> = [];
    store.set(placeChipAtom, "17");
    store.set(placeChipAtom, "red");
    store.sub(layoutBetsAtom, () =>
      seen.push(JSON.stringify(store.get(layoutBetsAtom))),
    );
    seen.push(JSON.stringify(store.get(layoutBetsAtom)));
    store.set(spinAtom);

    for (let ms = 0; ms < BALL_LANDS_MS; ms += STEP_MS) {
      await table.wait(ms === 0 ? 0 : STEP_MS);
    }

    expect(new Set(seen)).toEqual(
      new Set([JSON.stringify({ "17": BET_CENTS, red: BET_CENTS })]),
    );
  });

  it("shows all of it when the ball lands", async () => {
    const table = await rouletteTable();
    const { balanceCents } = shown(table);
    await table.betOnRed();
    await table.startSpin("32");

    await table.wait(BALL_LANDS_MS);

    expect(shown(table)).toEqual({
      pocket: "32",
      balanceCents: (balanceCents ?? 0) + BET_CENTS,
      past: ["32"],
      announced: "32 red. You won 10 credits.",
      isCaughtUp: true,
    });
  });
});

describe("a spin whose results have been held", () => {
  it("takes the chips, how your bets came out and the bar's line with it", async () => {
    const { store, playRound, wait } = await rouletteTable();
    await playRound("32");
    const read = () => [
      store.get(layoutChipsAtom).chips.length,
      store.get(betListAtom).rows.length,
      store.get(lastSpinAtom)?.pocket ?? null,
    ];
    await wait(WATCH_LANDED_MS);
    const held = read();

    await wait(RESULTS_HOLD_MS);

    expect([held, read()]).toEqual([
      [1, 1, "32"],
      [0, 0, null],
    ]);
  });

  it("changes neither your balance, the past numbers nor what's announced", async () => {
    const table = await rouletteTable();
    await table.playRound("32");
    const before = shown(table);

    await table.wait(WATCH_LANDED_MS + RESULTS_HOLD_MS);

    expect(shown(table)).toEqual({ ...before, pocket: null });
  });
});

describe("the past numbers", () => {
  it("have the newest first", async () => {
    const table = await rouletteTable();
    await table.playRound("32");
    await table.playRound("00");

    expect(table.store.get(pastPocketsAtom)).toEqual(["00", "32"]);
  });
});

describe("where the camera looks", () => {
  it("goes to the wheel as bets lock", async () => {
    const { store, betOnRed, startSpin } = await rouletteTable();
    await betOnRed();
    await startSpin();

    expect(store.get(isWatchingWheelAtom)).toBe(true);
  });

  it("stays on the wheel for a moment after the ball lands", async () => {
    const { store, betOnRed, startSpin, wait } = await rouletteTable();
    await betOnRed();
    await startSpin();
    await wait(BALL_LANDS_MS);

    await wait(WATCH_LANDED_MS - 1);

    expect(store.get(isWatchingWheelAtom)).toBe(true);
  });

  it("goes back to the layout after that", async () => {
    const { store, betOnRed, startSpin, wait } = await rouletteTable();
    await betOnRed();
    await startSpin();
    await wait(BALL_LANDS_MS);

    await wait(WATCH_LANDED_MS);

    expect(store.get(isWatchingWheelAtom)).toBe(false);
  });

  it("stays on the wheel when the next spin starts before it has gone back", async () => {
    const { store, betOnRed, startSpin, wait } = await rouletteTable();
    await betOnRed();
    await startSpin();
    await wait(BALL_LANDS_MS);
    await betOnRed();
    await startSpin();
    await wait(WATCH_LANDED_MS - 1);

    await wait(1);

    expect(store.get(isWatchingWheelAtom)).toBe(true);
  });

  it("stays on the layout with reduced motion", async () => {
    const { store, timeline, betOnRed, startSpin } = await rouletteTable();
    timeline.setInstant("reducedMotion", true, performance.now());
    const looks: Array<boolean> = [];
    store.sub(isWatchingWheelAtom, () =>
      looks.push(store.get(isWatchingWheelAtom)),
    );
    await betOnRed();
    await startSpin();

    expect(looks).toEqual([]);
  });
});

/** A table with a ball rolling. */
async function rolling() {
  const table = await rouletteTable();
  await table.betOnRed();
  await table.startSpin();
  const { store } = table;
  return {
    ...table,
    switchView: () => store.set(switchViewAtom),
    isWheelInView: () => store.get(isWheelInViewAtom),
    isWatching: () => store.get(isWatchingWheelAtom),
    async spinAgain() {
      await table.betOnRed();
      await table.startSpin();
    },
  };
}

/** The same with the ball just landed. */
async function landed() {
  const table = await rolling();
  await table.wait(BALL_LANDS_MS);
  return table;
}

/** The same once the camera has gone back to the layout. */
async function betting() {
  const table = await landed();
  await table.wait(WATCH_LANDED_MS);
  return table;
}

describe("switching between the wheel and the layout", () => {
  it("holds the layout for the rest of the roll", async () => {
    const { switchView, isWheelInView, wait } = await rolling();

    switchView();
    await wait(BALL_LANDS_MS - 1);

    expect(isWheelInView()).toBe(false);
  });

  it("leaves the spin on screen while the ball rolls", async () => {
    const { switchView, isWatching } = await rolling();

    switchView();

    expect(isWatching()).toBe(true);
  });

  it("holds the layout as someone else sits down mid-roll", async () => {
    const { store, table, hear } = watchedRoulette([YOU]);
    await hear(table.act(YOU, RED));
    const [lock] = table.spin("17");
    await hear(lock!);
    store.set(switchViewAtom);

    await hear(table.seatOther(OTHER));

    expect(store.get(isWheelInViewAtom)).toBe(false);
  });

  it("ends the spin as the ball lands when you're at the layout", async () => {
    const { switchView, isWatching, wait } = await rolling();
    switchView();

    await wait(BALL_LANDS_MS);

    expect(isWatching()).toBe(false);
  });

  it("follows the spin again once you're back at the wheel mid-roll", async () => {
    const { switchView, isWheelInView, wait } = await rolling();
    switchView();
    switchView();
    await wait(BALL_LANDS_MS);
    const atLanding = isWheelInView();

    await wait(WATCH_LANDED_MS);

    expect([atLanding, isWheelInView()]).toEqual([true, false]);
  });

  it("ends the spin at once for the layout after the ball has landed", async () => {
    const { switchView, isWatching } = await landed();

    switchView();

    expect(isWatching()).toBe(false);
  });

  it("stops the watch's timer with it", async () => {
    const { switchView } = await landed();
    const before = vi.getTimerCount();

    switchView();

    expect(vi.getTimerCount()).toBe(before - 1);
  });

  it("holds the wheel past the time the watch would have ended", async () => {
    const { switchView, isWheelInView, wait } = await landed();
    switchView();
    switchView();

    await wait(2 * WATCH_LANDED_MS);

    expect(isWheelInView()).toBe(true);
  });

  it("holds the wheel while you bet", async () => {
    const { switchView, isWheelInView, betOnRed, wait } = await betting();
    switchView();

    await betOnRed();
    await wait(2 * WATCH_LANDED_MS);

    expect(isWheelInView()).toBe(true);
  });

  it("has no spin on screen for a wheel you've chosen", async () => {
    const { switchView, isWatching } = await betting();

    switchView();

    expect(isWatching()).toBe(false);
  });

  it("goes back to the layout from a wheel you've chosen", async () => {
    const { switchView, isWheelInView } = await betting();
    switchView();

    switchView();

    expect(isWheelInView()).toBe(false);
  });

  it("goes back to the layout after the next spin from a wheel you've chosen", async () => {
    const { switchView, isWheelInView, spinAgain, wait } = await betting();
    switchView();
    await spinAgain();
    await wait(BALL_LANDS_MS);

    await wait(WATCH_LANDED_MS);

    expect(isWheelInView()).toBe(false);
  });

  it("goes to the wheel for the next spin after a layout chosen mid-roll", async () => {
    const { switchView, isWheelInView, spinAgain, wait } = await rolling();
    switchView();
    await wait(WHEEL_STOPS_MS);

    await spinAgain();

    expect(isWheelInView()).toBe(true);
  });

  it("goes to the wheel for a spin that locks before you choose the layout", async () => {
    const { switchView, isWheelInView, spinAgain, wait } = await landed();
    await spinAgain();
    switchView();

    await wait(WHEEL_STOPS_MS - BALL_LANDS_MS);

    expect(isWheelInView()).toBe(true);
  });

  it("goes back to the layout as the next spin lands with reduced motion", async () => {
    const { switchView, isWheelInView, spinAgain, timeline } = await betting();
    timeline.setInstant("reducedMotion", true, performance.now());
    switchView();
    const chosen = isWheelInView();

    await spinAgain();

    expect([chosen, isWheelInView()]).toEqual([true, false]);
  });

  it("goes back to the layout when a reconnect brings a spin you missed", () => {
    const { table, store, broadcast } = sharedRoulette();
    store.set(switchViewAtom);
    table.act(YOU, RED);
    table.spin("17");

    broadcast(table.snapshot());

    expect(store.get(isWheelInViewAtom)).toBe(false);
  });

  it("holds the wheel when a window closes with no bets", async () => {
    const { store, table, hear } = watchedRoulette([YOU]);
    store.set(switchViewAtom);
    await hear(table.act(YOU, RED));
    await hear(table.act(YOU, { type: "setBets", bets: {} }));

    await hear(table.expire());

    expect(store.get(isWheelInViewAtom)).toBe(true);
  });

  it("changes nothing you have down", async () => {
    const { store } = await rouletteTable();
    store.set(placeChipAtom, "17");
    const before = store.get(layoutBetsAtom);

    store.set(switchViewAtom);

    expect(store.get(layoutBetsAtom)).toEqual(before);
  });

  it("works with no seat", () => {
    const { store } = watchedRoulette([OTHER]);

    store.set(switchViewAtom);

    expect(store.get(isWheelInViewAtom)).toBe(true);
  });

  it("starts at the layout again once the table's left", async () => {
    const { switchView, isWheelInView, unbind } = await betting();
    switchView();

    unbind();

    expect(isWheelInView()).toBe(false);
  });
});

describe("the bound atoms", () => {
  it("hold a seat with a bet still on screen in its place", async () => {
    const { store, betOnRed, startSpin } = await rouletteTable();
    await betOnRed();
    await startSpin("0");

    expect(store.get(ROULETTE_GAME_ATOMS.hasBetOut)).toBe(true);
  });

  it("let go of the seat once the ball has landed", async () => {
    const { store, playRound } = await rouletteTable();
    await playRound("0");

    expect(store.get(ROULETTE_GAME_ATOMS.hasBetOut)).toBe(false);
  });

  it("have a player with credits not broke", async () => {
    const { store } = await rouletteTable();

    expect(store.get(isBrokeAtom)).toBe(false);
  });

  it("clear what was shown when the table is unbound", async () => {
    const table = await rouletteTable();
    await table.playRound("32");

    table.unbind();

    expect(table.store.get(pastPocketsAtom)).toEqual([]);
  });
});

describe("your stats", () => {
  it("don't change while the ball rolls", async () => {
    const { store, betOnRed, startSpin, wait } = await rouletteTable();
    await betOnRed();
    await startSpin("32");

    await wait(BALL_LANDS_MS - STEP_MS);

    expect(store.get(rouletteStatsAtom)).toEqual(NO_ROULETTE_STATS);
  });

  it("have the spin once the ball lands", async () => {
    const { store, betOnRed, startSpin, wait } = await rouletteTable();
    await betOnRed();
    await startSpin("32");

    await wait(BALL_LANDS_MS);

    expect(store.get(rouletteStatsAtom)).toEqual({
      spins: 1,
      wageredCents: BET_CENTS,
      netCents: BET_CENTS,
      biggestWinCents: BET_CENTS,
    });
  });

  it("have a spin once when you change seats while its ball rolls", async () => {
    const { store, table, hear, wait } = watchedRoulette([]);
    await hear(table.seatYou(YOU));
    await hear(table.act(YOU, RED));
    await hear(table.act(YOU, { type: "ready" }));
    await hear(table.act(YOU, { type: "leave" }));
    await hear(table.seatYou(OTHER));

    await wait(BALL_LANDS_MS);

    expect(store.get(rouletteStatsAtom)).toEqual({
      spins: 1,
      wageredCents: BET_CENTS,
      netCents: -BET_CENTS,
      biggestWinCents: 0,
    });
  });

  it("clear when the table is unbound", async () => {
    const { store, playRound, unbind } = await rouletteTable();
    await playRound("32");

    unbind();

    expect(store.get(rouletteStatsAtom)).toEqual(NO_ROULETTE_STATS);
  });
});

/** A page that opens at a server's table. */
function openPage(
  table: ReturnType<typeof messageTable>,
  snapshot = table.snapshot(),
) {
  const { connection, broadcast } = fakeConnection<RouletteTypes>();
  const store = createStore();
  const timeline = createTimeline({
    onWake: () => undefined,
    sounds: SILENT_SPIN,
  });
  bindRouletteTable(store, connection, timeline);
  broadcast(snapshot);
  return { store, timeline, broadcast };
}

/** Two players at a server's table, you in the first seat. */
function sharedRoulette(balanceCents?: number) {
  const table = messageTable([YOU, OTHER], balanceCents);
  return { table, ...openPage(table) };
}

describe("a table with someone else at it", () => {
  it("lets you act while their bet still waits to land", () => {
    const { table, store, broadcast } = sharedRoulette();

    broadcast(table.act(OTHER, RED));

    expect(store.get(caughtUpAtom)).toBe(true);
  });

  it("has the numbers it missed from a snapshot", () => {
    const { table, store, broadcast } = sharedRoulette();
    for (const pocket of ["17", "8"] as const) {
      table.act(YOU, RED);
      table.spin(pocket);
    }

    broadcast(table.snapshot());

    expect(store.get(pastPocketsAtom)).toEqual(["8", "17"]);
  });

  it("gives a page that opens late every number from before it", () => {
    const table = messageTable([YOU, OTHER]);
    for (const pocket of ["17", "8", "00"] as const) {
      table.act(YOU, RED);
      table.spin(pocket);
    }

    const { store } = openPage(table);

    expect(store.get(pastPocketsAtom)).toEqual(["00", "8", "17"]);
  });

  it("shows a page that opens late the last spin until its hold is over by the page's clock", () => {
    const table = messageTable([YOU, OTHER]);
    table.act(YOU, RED);
    table.spin("17");
    const { view } = table.snapshot();
    const { store, timeline } = openPage(table, {
      kind: "snapshot",
      view: { ...view, ballLandsAt: Date.now() - RESULTS_HOLD_MS / 2 },
    });

    const shownPockets = [0, RESULTS_HOLD_MS / 2].map((ms) => {
      vi.advanceTimersByTime(ms);
      timeline.advance(performance.now());
      return store.get(lastSpinAtom)?.pocket ?? null;
    });

    expect(shownPockets).toEqual(["17", null]);
  });

  it("keeps the numbers at a snapshot with the ones it shows", () => {
    const { table, store, broadcast, timeline } = sharedRoulette();
    timeline.setInstant("reducedMotion", true, 0);
    for (const pocket of ["17", "8"] as const) {
      broadcast(table.act(YOU, RED));
      for (const message of table.spin(pocket)) {
        broadcast(message);
      }
    }

    broadcast(table.snapshot());

    expect(store.get(pastPocketsAtom)).toEqual(["8", "17"]);
  });

  it("has you broke with nothing down and too little to bet", () => {
    const { store } = sharedRoulette(50);

    expect(store.get(ROULETTE_GAME_ATOMS.isSeatBroke)).toBe(true);
  });
});

it("shows a round once when a reload or a dropped link comes back to it mid-roll", async () => {
  const table = serverRoulette();
  await table.otherBets();
  await table.lock();
  await table.wait(BALL_LANDS_MS / 2);
  const rolling = table.store.get(pastPocketsAtom);

  await table.reconnect();
  await table.wait(BALL_LANDS_MS);

  expect([rolling, table.store.get(pastPocketsAtom)]).toEqual([[], ["0"]]);
});

it("has a repeat of the last spin as yours when you've taken the seat it was from", async () => {
  const { store, table, hear, wait } = watchedRoulette([YOU]);
  await hear(table.act(YOU, RED));
  for (const message of table.spin("17")) {
    await hear(message);
  }
  await wait(BALL_LANDS_MS);
  await hear(table.act(YOU, { type: "leave" }));
  await hear(table.seatYou(YOU));
  await hear(table.act(YOU, RED));
  table.spin("17");
  const { view } = table.snapshot();

  await hear({
    kind: "snapshot",
    view: { ...view, ballLandsAt: (view.ballLandsAt ?? 0) + LATER_MS },
  });

  expect(store.get(lastSpinAtom)).toEqual({
    pocket: "17",
    netCents: -BET_CENTS,
  });
});

describe("the binding's answers", () => {
  const binding = rouletteBinding(
    createTimeline({ onWake: () => undefined, sounds: SILENT_SPIN }),
  );

  const ACTIONS: ReadonlyArray<PlayerAction> = [
    RED,
    { type: "ready" },
    { type: "leave" },
  ];

  it.each(ACTIONS)("takes $type as done from its own event", (action) => {
    const table = messageTable([YOU, OTHER]);
    table.act(OTHER, RED);

    expect(
      binding.isAnswered(
        { kind: "act", seat: YOU, action },
        table.act(YOU, action),
      ),
    ).toBe(true);
  });

  it("doesn't take someone else's bet as yours", () => {
    const table = messageTable([YOU, OTHER]);

    expect(
      binding.isAnswered(
        { kind: "act", seat: YOU, action: RED },
        table.act(OTHER, RED),
      ),
    ).toBe(false);
  });

  it("waits for nothing in someone else's bet", () => {
    const table = messageTable([YOU, OTHER]);
    const message = table.act(OTHER, RED);
    const events = message.kind === "update" ? message.events : [];

    expect(binding.lastAwaitedSeq(events, [YOU])).toBeNull();
  });

  it("waits for the end of a spin", () => {
    const table = messageTable([YOU, OTHER]);
    table.act(OTHER, RED);
    const last = table.spin("17").at(-1);
    const events = last?.kind === "update" ? last.events : [];

    expect(binding.lastAwaitedSeq(events, [YOU])).toBe(events.at(-1)?.seq);
  });

  it("waits for nothing without a seat", () => {
    const table = messageTable([OTHER]);
    table.act(OTHER, RED);
    const [message] = table.spin("17");
    const events = message?.kind === "update" ? message.events : [];

    expect(binding.lastAwaitedSeq(events, [])).toBeNull();
  });

  it("gives back a bet that's down when its player leaves", () => {
    const table = messageTable([YOU]);
    const { view } = table.act(YOU, RED);

    expect(binding.unlockedBetCents(view, view, YOU)).toBe(BET_CENTS);
  });

  it("gives back nothing for a bet a spin has paid", () => {
    const table = messageTable([YOU]);
    const { view: displayed } = table.act(YOU, RED);
    const latest = table.spin("17").at(-1)?.view ?? displayed;

    expect(binding.unlockedBetCents(latest, displayed, YOU)).toBe(0);
  });

  it("names the seat of a player released for not betting", () => {
    expect(
      binding.releasedSeat({
        type: "seatReleased",
        seat: OTHER,
        balanceCents: BET_CENTS,
        seq: 1,
      }),
    ).toBe(OTHER);
  });

  it("releases nobody in any other event", () => {
    expect(binding.releasedSeat({ type: "betsLocked", seq: 1 })).toBeNull();
  });

  it("has the table open for bets at once", () => {
    const { view }: { view: TableView } = messageTable([YOU]).snapshot();

    expect(binding.opensAt(view)).toBeNull();
  });
});

it("can send again once the table has answered", async () => {
  const { store, betOnRed } = await rouletteTable();
  await betOnRed();

  expect([store.get(sentMessageAtom), store.get(canSendAtom)]).toEqual([
    null,
    true,
  ]);
});
