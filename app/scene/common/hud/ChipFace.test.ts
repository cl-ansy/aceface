import { describe, expect, it } from "vitest";

import { chipLabel } from "@/scene/common/hud/ChipFace";

describe("chipLabel", () => {
  it.each([
    [1000, "1K"],
    [5000, "5K"],
    [10_000, "10K"],
  ] as const)("labels %s as %s", (credits, label) => {
    expect(chipLabel(credits)).toBe(label);
  });

  it("labels a value under 1,000 in full", () => {
    expect(chipLabel(500)).toBe("500");
  });
});
