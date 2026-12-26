import { describe, expect, it } from "vitest";

import { POCKETS } from "@aceface/engine/roulette";
import type { Pocket } from "@aceface/engine/roulette";

import { spinSummary } from "@/scene/roulette/panels/spinSummary";

/** Every number but these. */
function allBut(...left: ReadonlyArray<Pocket>): ReadonlyArray<Pocket> {
  return POCKETS.filter((pocket) => !left.includes(pocket));
}

/** What the row with this label says after it. */
function row(pastPockets: ReadonlyArray<Pocket>, label: string) {
  const found = spinSummary(pastPockets).rows.find(
    (each) => each.label === label,
  );
  return found && [found.note, found.value];
}

it("counts each color and zero", () => {
  const { rows } = spinSummary(["32", "17", "0", "00", "00", "1", "3"]);

  expect(rows.slice(0, 4)).toEqual([
    { label: "Red", value: "3" },
    { label: "Black", value: "1" },
    { label: "Number 0", value: "1" },
    { label: "Number 00", value: "2" },
  ]);
});

it("says how many spins it covers", () => {
  expect(spinSummary(["32", "17"]).title).toBe("Last 2 spins");
});

describe("the most frequent", () => {
  it("names one number", () => {
    expect(row(["8", "17", "8", "8"], "Most often")).toEqual(["3 times", "8"]);
  });

  it("names every number that ties", () => {
    expect(row(["32", "17", "5", "17", "32"], "Most often")).toEqual([
      "twice",
      "17, 32",
    ]);
  });

  it("names six that tie", () => {
    expect(row(["1", "2", "3", "4", "5", "6"], "Most often")).toEqual([
      "once",
      "1, 2, 3, 4, 5, 6",
    ]);
  });

  it("counts seven that tie", () => {
    expect(row(["1", "2", "3", "4", "5", "6", "7"], "Most often")).toEqual([
      "once",
      "7 numbers",
    ]);
  });
});

describe("the least frequent", () => {
  it("has no row beside the numbers that never came up", () => {
    expect(row(["17"], "Least often")).toBeUndefined();
  });

  it("counts the numbers that never came up", () => {
    expect(row(["17", "17"], "Never")).toEqual([undefined, "37 numbers"]);
  });

  it("names the few that never came up", () => {
    expect(row(allBut("0", "29"), "Never")).toEqual([undefined, "0, 29"]);
  });

  it("names those that came up once when every number has", () => {
    expect(row([...POCKETS, ...allBut("8")], "Least often")).toEqual([
      "once",
      "8",
    ]);
  });
});

it("sums up a table with one spin", () => {
  expect(spinSummary(["17"])).toEqual({
    title: "Last spin",
    rows: [
      { label: "Red", value: "0" },
      { label: "Black", value: "1" },
      { label: "Number 0", value: "0" },
      { label: "Number 00", value: "0" },
      { label: "Most often", note: "once", value: "17" },
      { label: "Never", value: "37 numbers" },
    ],
  });
});
