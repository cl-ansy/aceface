import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { Countdown } from "@/scene/blackjack/countdown";
import { TimeLeft } from "@/scene/blackjack/CountdownLine";

const LENGTH_MS = 25_000;
const DRAIN = "countdown-drain";

function timeLeft(
  seconds: number,
  { isYours = true, isMotionReduced = false } = {},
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
    />,
  );
}

describe("TimeLeft", () => {
  it("drains a line", () => {
    expect(timeLeft(20)).toContain(`${DRAIN} ${LENGTH_MS}ms`);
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

  it("shows no moving line with reduced motion", () => {
    expect(timeLeft(20, { isMotionReduced: true })).not.toContain(DRAIN);
  });

  it("counts every second with reduced motion", () => {
    expect(timeLeft(20, { isMotionReduced: true })).toContain(">20<");
  });
});
