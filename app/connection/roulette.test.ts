import { expect, it } from "vitest";

import { onOwnClock } from "@/connection/roulette";
import { messageTable } from "@/scene/roulette/timeline/testing";

const AHEAD_MS = 5000;

/** The message that opens a betting window. The table's clock stays at 0. */
function windowOpened() {
  const table = messageTable([1, 2]);
  const bet = table.act(1, { type: "setBets", bets: { red: 1000 } });
  return { table, bet, at: bet.view.deadline?.at ?? 0 };
}

it("moves the window's end onto the page's clock, in the view and its event alike", () => {
  const { bet, at } = windowOpened();

  const moved = onOwnClock({ ...bet, sentAt: 0 }, AHEAD_MS);

  expect(moved).toMatchObject({
    view: { deadline: { timer: "betting", at: at + AHEAD_MS } },
    events: [{ type: "betsSet", deadlineAt: at + AHEAD_MS }],
  });
});

it("moves a snapshot's window", () => {
  const { table, at } = windowOpened();

  const moved = onOwnClock({ ...table.snapshot(), sentAt: 0 }, AHEAD_MS);

  expect(moved.view.deadline?.at).toBe(at + AHEAD_MS);
});

it("leaves bets that opened no window without a time", () => {
  const { table } = windowOpened();
  const second = table.act(2, { type: "setBets", bets: { black: 1000 } });

  const moved = onOwnClock({ ...second, sentAt: 0 }, AHEAD_MS);

  expect(moved).toMatchObject({ events: [{ deadlineAt: null }] });
});

it("moves when the ball lands, in the view and its event alike", () => {
  const { table } = windowOpened();
  const spun = table.expire();
  const landsAt = spun.view.ballLandsAt ?? 0;

  const moved = onOwnClock({ ...spun, sentAt: 0 }, AHEAD_MS);

  expect(moved).toMatchObject({
    view: { ballLandsAt: landsAt + AHEAD_MS },
    events: expect.arrayContaining([
      expect.objectContaining({
        type: "roundEnded",
        ballLandsAt: landsAt + AHEAD_MS,
      }),
    ]),
  });
});

it("leaves a table with no spin yet without a landing", () => {
  const { table } = windowOpened();

  const moved = onOwnClock({ ...table.snapshot(), sentAt: 0 }, AHEAD_MS);

  expect(moved.view.ballLandsAt).toBeNull();
});
