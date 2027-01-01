import { describe, expect, it } from "vitest";

import type {
  ClientEvent,
  Hand,
  HandResult,
  PlayerAction,
  SeatNumber,
} from "@aceface/engine/blackjack";

import { resultSounds } from "@/scene/blackjack/seatSounds";
import { messageTable } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import type { LandedEvent } from "@/scene/blackjack/timeline/timeline";

const SEAT = 3;
const OTHER_SEAT = 4;
const LATER_MS = 60_000;

/** What landed in a round where your seat bets and then takes these actions. */
function landed(
  shoe: Hand,
  actions: ReadonlyArray<PlayerAction>,
): ReadonlyArray<LandedEvent> {
  const table = messageTable([SEAT], shoe);
  const timeline = createTimeline({ onWake: () => undefined });
  const all: Array<LandedEvent> = [];
  timeline.subscribe((_view, events) => {
    all.push(...events);
  });
  timeline.receive(table.snapshot(), 0);
  const messages = [
    () => table.bet(),
    ...actions.map((action) => () => table.act(action)),
  ];
  for (const [index, message] of messages.entries()) {
    const now = (index + 1) * LATER_MS;
    timeline.receive(message(), now);
    timeline.advance(now + LATER_MS / 2);
  }
  return all;
}

const STAND: PlayerAction = { type: "stand" };
const WIN: Hand = ["ST", "D7", "S9", "CT"];
// A round that ended in a win, for hands with other results to be put in.
const WON = landed(WIN, [STAND]);

/** These results landing together, each at its seat. */
function settledTogether(
  ...results: ReadonlyArray<readonly [HandResult, SeatNumber]>
): ReadonlyArray<LandedEvent> {
  const settled = WON.find(({ event }) => event.type === "handSettled");
  if (settled?.event.type !== "handSettled") {
    throw new Error("No hand settled");
  }
  const { event, view } = settled;
  return results.map(([result, seat]) => {
    const other: ClientEvent = { ...event, result, seat };
    return { event: other, view };
  });
}

const atSeat = (): SeatNumber => SEAT;

describe("resultSounds", () => {
  it.each<[HandResult, string, Hand, ReadonlyArray<PlayerAction>]>([
    ["win", "result-win", WIN, [STAND]],
    [
      "evenMoney",
      "result-win",
      ["SA", "HA", "SK", "C8"],
      [{ type: "evenMoney", take: true }],
    ],
    ["blackjack", "result-blackjack", ["SA", "D7", "SK", "C8"], []],
    ["push", "result-push", ["ST", "D9", "S9", "CT"], [STAND]],
    ["lose", "result-lose", ["ST", "D9", "S7", "CT"], [STAND]],
    ["bust", "result-lose", ["ST", "D7", "H6", "C8", "SK"], [{ type: "hit" }]],
    [
      "surrender",
      "result-lose",
      ["ST", "D9", "H6", "CT"],
      [{ type: "surrender" }],
    ],
  ])("has a sound for your %s: %s", (_result, sound, shoe, actions) => {
    expect([...resultSounds(landed(shoe, actions), atSeat)]).toEqual([sound]);
  });

  it("has none for another seat's result", () => {
    const sounds = resultSounds(settledTogether(["win", OTHER_SEAT]), atSeat);

    expect([...sounds]).toEqual([]);
  });

  it("has none while you only watch", () => {
    expect([...resultSounds(WON, () => null)]).toEqual([]);
  });

  it("has one for two wins together", () => {
    const sounds = resultSounds(
      settledTogether(["win", SEAT], ["win", SEAT]),
      atSeat,
    );

    expect([...sounds]).toEqual(["result-win"]);
  });

  it("has both for a win and a loss together", () => {
    const sounds = resultSounds(
      settledTogether(["win", SEAT], ["lose", SEAT]),
      atSeat,
    );

    expect([...sounds]).toEqual(["result-win", "result-lose"]);
  });
});
