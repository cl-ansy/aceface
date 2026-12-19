import { describe, expect, it } from "vitest";

import { formatCredits } from "@/lib/currency";

describe("formatCredits", () => {
  it.each([
    [750, "7.50 credits"],
    [100_000, "1,000.00 credits"],
    [0, "0.00 credits"],
    [-1500, "-15.00 credits"],
  ])("writes %i cents as %s", (cents, text) => {
    expect(formatCredits(cents)).toBe(text);
  });
});
