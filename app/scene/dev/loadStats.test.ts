import { afterEach, expect, it, vi } from "vitest";

import { loadStats } from "@/scene/dev/loadStats";
import StatsFailed from "@/scene/dev/StatsFailed";

const STATS_PATH = "@/scene/dev/Stats";
const Stats = () => null;

afterEach(() => {
  vi.doUnmock(STATS_PATH);
  vi.resetModules();
});

it("loads Stats", async () => {
  vi.doMock(STATS_PATH, () => ({ default: Stats }));

  const { default: loaded } = await loadStats();

  expect(loaded).toBe(Stats);
});

it("says so instead of failing the table when the chunk is gone", async () => {
  vi.doMock(STATS_PATH, () => {
    throw new TypeError("Failed to fetch dynamically imported module");
  });

  const { default: loaded } = await loadStats();

  expect(loaded).toBe(StatsFailed);
});
