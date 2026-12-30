import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { roulette } from "./game.ts";
import { createTableRules, DEFAULT_TABLE_RULES } from "./rules.ts";
import { SPOTS } from "./spots.ts";
import type { TableState } from "./state.ts";
import type { StoredTable } from "./storedTable.ts";
import { applied, landingOn, timedOut } from "./testing/tables.ts";
import type { Step } from "./testing/tables.ts";
import type { Pocket } from "./wheel.ts";

// Tables as a Durable Object stores them: one nobody has sat at, one with a
// bet on every spot, one between rounds, all three from before past numbers
// were kept, one with some, all four with a balance on each seat, and one with
// bets down and balances apart from the seats. They stand for the tables already out there, so
// a change to TableState never regenerates them.
const FRESH = "storedFresh.json";
const MID_WINDOW = "storedMidWindow.json";
const BETWEEN_ROUNDS = "storedBetweenRounds.json";
const WITH_PAST_POCKETS = "storedWithPastPockets.json";
const WITH_BALANCES = "storedWithBalances.json";

function readStoredTable(fileName: string): StoredTable {
  const file = new URL(`testing/${fileName}`, import.meta.url);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the claim under test
  return JSON.parse(readFileSync(file, "utf8")) as StoredTable;
}

/** The table as the Worker loads it. */
function loadStoredTable(fileName: string): TableState {
  return roulette.withTimeLimits(readStoredTable(fileName), createTableRules());
}

function endedRound({ events }: Step) {
  return events.map(roulette.roundResult).find((result) => result !== null);
}

/** The table stored between rounds, with seat 1's last bets down again. */
function repeated(): TableState {
  const stored = loadStoredTable(BETWEEN_ROUNDS);
  const { lastBets } = roulette.viewFor(stored, [1]).you?.seats[0] ?? {};
  return applied(
    stored,
    { type: "setBets", seat: 1, bets: lastBets ?? {} },
    { now: stored.ballLandsAt ?? 0 },
  ).state;
}

describe("a table stored with a bet on every spot", () => {
  it("has each of the engine's spots", () => {
    const { seats } = loadStoredTable(MID_WINDOW);

    expect(Object.keys(seats[2]?.bets ?? {}).toSorted()).toEqual(
      SPOTS.map(({ id }) => id).toSorted(),
    );
  });

  // Worked out from the fixture's amounts apart from the engine.
  it.each<[Pocket, number]>([
    ["0", -824_800],
    ["00", -811_600],
    ["2", 129_900],
    ["17", 212_500],
    ["36", -314_400],
  ])("pays them as it always did when %s lands", (pocket, netCents) => {
    const spun = timedOut(loadStoredTable(MID_WINDOW), {
      randomInt: landingOn(pocket),
    });

    expect(endedRound(spun)?.seats[0]).toMatchObject({ seat: 2, netCents });
  });

  it("keeps the deadline it was stored with", () => {
    expect(loadStoredTable(MID_WINDOW).nextDeadline).toEqual({
      id: 8,
      timer: "betting",
      at: 1_798_286_465_000,
    });
  });

  it("refuses bets from before its window, and takes them from in it", () => {
    const stored = loadStoredTable(MID_WINDOW);

    const late = [6, 7].map((seq) =>
      roulette.isLate(stored, { type: "ready" }, seq),
    );

    expect(late).toEqual([true, false]);
  });
});

describe("a table stored between rounds", () => {
  it("keeps its rules but for the betting window", () => {
    const { rules } = loadStoredTable(BETWEEN_ROUNDS);

    // A new rule is added here with what tables did before it existed.
    expect(rules).toEqual({
      minBetCents: 500,
      maxBetCents: 100_000,
      bettingWindowMs: DEFAULT_TABLE_RULES.bettingWindowMs,
    });
  });

  it("shows its last round", () => {
    const { lastRound } = roulette.viewFor(loadStoredTable(BETWEEN_ROUNDS), []);

    expect(lastRound).toMatchObject({
      pocket: "17",
      seats: [
        { seat: 1, netCents: 18_500 },
        { seat: 4, netCents: -1500 },
      ],
    });
  });

  it("starts its past numbers from its last round", () => {
    expect(loadStoredTable(BETWEEN_ROUNDS).pastPockets).toEqual(["17"]);
  });

  it("takes a player's last bets again", () => {
    const spun = timedOut(repeated(), { randomInt: landingOn("17") });

    expect(endedRound(spun)?.seats).toMatchObject([
      { seat: 1, netCents: 18_500 },
    ]);
  });

  it("releases the seat that misses its third window", () => {
    const { events } = timedOut(repeated(), { randomInt: landingOn("0") });

    expect(events.filter(({ type }) => type === "seatReleased")).toMatchObject([
      { seat: 8, balanceCents: 75_000 },
    ]);
  });

  it("releases everyone when the idle timer runs out", () => {
    const { events } = timedOut(loadStoredTable(BETWEEN_ROUNDS));

    expect(events).toMatchObject([
      { type: "seatReleased", seat: 1, balanceCents: 127_000 },
      { type: "seatReleased", seat: 4, balanceCents: 48_500 },
      { type: "seatReleased", seat: 8, balanceCents: 75_000 },
    ]);
  });
});

describe("a table stored with past numbers", () => {
  it("keeps them", () => {
    expect(loadStoredTable(WITH_PAST_POCKETS).pastPockets).toEqual([
      "00",
      "32",
      "0",
      "17",
    ]);
  });

  it("adds the next spin's", () => {
    const { state } = timedOut(loadStoredTable(WITH_PAST_POCKETS), {
      randomInt: landingOn("5"),
    });

    expect(state.pastPockets).toEqual(["5", "00", "32", "0", "17"]);
  });
});

describe("a table stored with a balance on each seat", () => {
  it("takes a new player with a balance of their own", () => {
    const stored = loadStoredTable(BETWEEN_ROUNDS);

    const { state } = applied(stored, {
      type: "join",
      seat: 2,
      balanceCents: 5000,
    });

    const { 2: joined, ...others } = roulette.viewFor(state, []).seats;
    expect(joined?.balanceCents).toBe(5000);
    expect(others).toEqual(roulette.viewFor(stored, []).seats);
  });

  it("pays a player's winnings into what they had", () => {
    const { state } = timedOut(loadStoredTable(WITH_PAST_POCKETS), {
      randomInt: landingOn("2"),
    });

    // Seat 3's 20 on black pays even money.
    expect(roulette.viewFor(state, []).seats).toMatchObject({
      3: { balanceCents: 100_000 },
      6: { balanceCents: 57_000 },
    });
  });
});

describe("a table stored with balances apart from its seats", () => {
  it("loads as it was stored", () => {
    expect(loadStoredTable(WITH_BALANCES)).toEqual(
      readStoredTable(WITH_BALANCES),
    );
  });

  it("pays each player for their own bets", () => {
    const { state } = timedOut(loadStoredTable(WITH_BALANCES), {
      randomInt: landingOn("17"),
    });

    // Seat 2 wins 175 on 17 and loses 10 on red. Seat 5 wins 20 on black.
    expect(roulette.viewFor(state, []).seats).toMatchObject({
      2: { balanceCents: 115_500 },
      5: { balanceCents: 62_000 },
    });
  });
});

describe("a table stored before anyone sat", () => {
  it("takes a first player", () => {
    const { state } = applied(loadStoredTable(FRESH), {
      type: "join",
      seat: 1,
      balanceCents: 1000,
    });

    expect(roulette.viewFor(state, []).seats[1]?.balanceCents).toBe(1000);
  });

  it("has no past numbers", () => {
    expect(loadStoredTable(FRESH).pastPockets).toEqual([]);
  });
});
