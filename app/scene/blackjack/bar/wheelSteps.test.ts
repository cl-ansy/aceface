import { describe, expect, it } from "vitest";

import { wheelSteps } from "@/scene/blackjack/bar/wheelSteps";

const PIXELS = 0;
const LINES = 1;
const PAGES = 2;

describe("wheelSteps", () => {
  it("steps up once for a wheel notch up", () => {
    expect(wheelSteps(0, -100, PIXELS).steps).toBe(1);
  });

  it("steps down once for a wheel notch down", () => {
    expect(wheelSteps(0, 100, PIXELS).steps).toBe(-1);
  });

  it("steps once for three lines", () => {
    expect(wheelSteps(0, -3, LINES).steps).toBe(1);
  });

  it("steps once for a page", () => {
    expect(wheelSteps(0, 1, PAGES).steps).toBe(-1);
  });

  it("carries a small delta without stepping", () => {
    expect(wheelSteps(0, -30, PIXELS)).toEqual({ steps: 0, carry: 30 });
  });

  it("steps once small deltas add up to a notch", () => {
    const first = wheelSteps(0, -60, PIXELS);

    expect(wheelSteps(first.carry, -60, PIXELS)).toEqual({
      steps: 1,
      carry: 20,
    });
  });

  it("drops the carry when the wheel turns the other way", () => {
    expect(wheelSteps(60, 100, PIXELS)).toEqual({ steps: -1, carry: 0 });
  });
});
