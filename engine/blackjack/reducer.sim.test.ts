import { describe, expect, it } from "vitest";

import { EVENT_TYPES } from "./events.ts";
import { fuzzTables, INVARIANTS } from "./testing/fuzz.ts";

// A failure names its table and step; rerun with the same seed to replay it.
const SEED = 20_261_218;
const TABLES = 200;
const STEPS_PER_TABLE = 300;

describe("random tables", () => {
  const report = fuzzTables({
    seed: SEED,
    tables: TABLES,
    steps: STEPS_PER_TABLE,
  });

  it.each(INVARIANTS)("never break the %s invariant", (invariant) => {
    expect(report.violations[invariant]).toEqual([]);
  });

  it("reach every event type", () => {
    const missing = EVENT_TYPES.filter((type) => !report.eventTypes.has(type));

    expect(missing).toEqual([]);
  });

  it("run a shoe out mid-round", () => {
    expect(report.midRoundShuffles).toBeGreaterThan(0);
  });

  it("release the seats of a table nobody bets at", () => {
    expect(report.idleReleases).toBeGreaterThan(0);
  });

  it("take a funded balance as one bet at a table without a maximum", () => {
    expect(report.fundedBetsWithoutMaximum).toBeGreaterThan(0);
  });
});
