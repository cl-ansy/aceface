import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Countdown } from "@/scene/blackjack/countdown";
import { TimeLeft } from "@/scene/blackjack/CountdownLine";

const LENGTH_MS = 25_000;
const DRAIN = "countdown-drain";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

function timeLeft(
  seconds: number,
  { isYours = true, isMotionReduced = false, isPageVisible = true } = {},
): string {
  const countdown: Countdown = {
    timer: "turn",
    at: Date.now() + seconds * 1000,
    lengthMs: LENGTH_MS,
    isYours,
  };
  return renderToStaticMarkup(
    <TimeLeft
      countdown={countdown}
      seconds={seconds}
      isMotionReduced={isMotionReduced}
      isPageVisible={isPageVisible}
    />,
  );
}

describe("TimeLeft", () => {
  it("drains a whole line over the window", () => {
    expect(timeLeft(25)).toContain(`${DRAIN} 25000ms linear 0ms both`);
  });

  it("starts a line part-way when some of the time is gone", () => {
    expect(timeLeft(20)).toContain(`${DRAIN} 25000ms linear -5000ms both`);
  });

  it("holds a full line until the window's time starts", () => {
    expect(timeLeft(28)).toContain(`${DRAIN} 25000ms linear 3000ms both`);
  });

  it("holds an empty line once the time is gone", () => {
    expect(timeLeft(-2)).toContain(`${DRAIN} 25000ms linear -27000ms both`);
  });

  it("draws no line in a hidden tab, so it's placed afresh on the way back", () => {
    expect(timeLeft(20, { isPageVisible: false })).not.toContain(DRAIN);
  });

  it("shows no number while there's plenty of time", () => {
    expect(timeLeft(6)).not.toContain(">6<");
  });

  it("counts your last five seconds", () => {
    expect(timeLeft(5)).toContain(">5<");
  });

  it("counts nothing on someone else's time", () => {
    expect(timeLeft(5, { isYours: false })).not.toContain(">5<");
  });

  it("drains nothing with reduced motion", () => {
    expect(timeLeft(20, { isMotionReduced: true })).not.toContain(DRAIN);
  });

  it("lets a tap through its number to the keys around it", () => {
    expect(timeLeft(5)).toMatch(
      /<span class="[^"]*pointer-events-none[^"]*">5</,
    );
  });

  it("counts every second with reduced motion", () => {
    expect(timeLeft(20, { isMotionReduced: true })).toContain(">20<");
  });
});
