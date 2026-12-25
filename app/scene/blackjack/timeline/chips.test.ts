import { describe, expect, it } from "vitest";

import { MARKER_CENTS, publicView } from "@aceface/engine/blackjack";
import type {
  Hand,
  ClientEvent,
  PlayerAction,
  SeatNumber,
} from "@aceface/engine/blackjack";

import type { TableMessage } from "@/connection/TableConnection";
import { chipStack } from "@/scene/blackjack/pieces/chipStack";
import { TABLE } from "@/lib/table";
import { chipLayout } from "@/scene/blackjack/pieces/layout";
import { RACK_PLACES, trayPose } from "@/scene/blackjack/pieces/rack";
import { choreograph } from "@/scene/blackjack/timeline/choreography";
import type { InstanceFrame } from "@/scene/blackjack/timeline/instancePool";
import { layoutSteps, messageTable } from "@/scene/blackjack/timeline/testing";
import { CHIP_MS } from "@/scene/blackjack/timeline/timing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import type { Timeline } from "@/scene/blackjack/timeline/timeline";
import {
  chipDenomination,
  chipLayerIndex,
} from "@/scene/common/meshes/chipModel";

const SEAT = 3;
const OTHER_SEAT = 4;
const IDLE_SEAT = 5;
const LATER_MS = 60_000;
const STEP_MS = 10;
const BET_CENTS = 1200;
const FIFTY_CREDITS_CENTS = 5000;
// 10-6 against the dealer's 7 up and 8 in the hole, then a king.
const TEN_SIX_SHOE: Hand = ["ST", "D7", "H6", "C8", "SK"];
// 10-6 against an ace up, with an 8 in the hole.
const ACE_UP_SHOE: Hand = ["ST", "HA", "H6", "C8"];
// 10-7 against the dealer's 10 up and 7 in the hole: a push on a stand.
const PUSH_SHOE: Hand = ["ST", "DT", "H7", "C7"];
// 10-6 against the dealer's 10 up and 7 in the hole, which a surrender gives up on.
const SURRENDER_SHOE: Hand = ["ST", "DT", "H6", "C7"];
// 10-6 against an ace up and a king in the hole, so insurance pays.
const DEALER_BLACKJACK_SHOE: Hand = ["ST", "HA", "H6", "CK"];
// Insurance on BET_CENTS is 6 credits, which pays 2 to 1.
const INSURANCE_WIN_CREDITS = 12;
// Seat 3 stands on 20 and wins; seat 4 stands on 12 and loses to the dealer's 18.
const WIN_THEN_LOSS_SHOE: Hand = ["ST", "S5", "D8", "SK", "H7", "DT"];
const TWENTY_CREDITS_CENTS = 2000;
const THIRTY_CREDITS_CENTS = 3000;

function chipKeys(message: TableMessage): ReadonlyArray<string> {
  return [...chipLayout(publicView(message.view)).keys()];
}

/** A one-seat table with BET_CENTS bet and the deal landed. */
function dealt(shoe: Hand) {
  const table = messageTable([SEAT], shoe);
  const timeline = createTimeline({ onWake: () => undefined });
  timeline.receive(table.snapshot(), 0);
  const bet = table.act({ type: "bet", amountCents: BET_CENTS });
  timeline.receive(bet, 0);
  timeline.advance(LATER_MS);
  return { table, timeline, bet };
}

/** The slots the timeline gives the purse chips of a message's view. */
function purseSlots(
  timeline: Timeline,
  message: TableMessage,
): ReadonlySet<number | undefined> {
  return new Set(
    [...chipLayout(publicView(message.view)).keys()].flatMap((key) =>
      key.startsWith("purse:") ? [timeline.frameFor(key)?.slot] : [],
    ),
  );
}

/** The stack chips' slots for SEAT's first hand. */
function stackSlots(timeline: Timeline): ReadonlySet<number | undefined> {
  return new Set(
    chipStack(BET_CENTS).map(
      (_, index) => timeline.frameFor(`stack:${SEAT}:0:${index}`)?.slot,
    ),
  );
}

/** Every chip frame from `from` to `to`, in order, a step apart, leaving out the `skipped` slots. */
function chipFrames(
  timeline: Timeline,
  from: number,
  to: number,
  skipped: ReadonlySet<number | undefined> = new Set(),
): ReadonlyArray<ReadonlyArray<InstanceFrame>> {
  const steps: Array<ReadonlyArray<InstanceFrame>> = [];
  for (let now = from; now <= to; now += STEP_MS) {
    timeline.advance(now);
    steps.push(
      timeline
        .changedInstances()
        .filter(({ piece, slot }) => piece === "chip" && !skipped.has(slot)),
    );
  }
  return steps;
}

/** The most chips shown at once over the steps. */
function mostChipsShown(
  steps: ReadonlyArray<ReadonlyArray<InstanceFrame>>,
): number {
  const visible = new Map<number, boolean>();
  let most = 0;
  for (const frames of steps) {
    for (const frame of frames) {
      visible.set(frame.slot, frame.visible);
    }
    most = Math.max(most, [...visible.values()].filter(Boolean).length);
  }
  return most;
}

describe("chipLayout", () => {
  it("keeps a seat's stack where it is when bets lock", () => {
    const table = messageTable([SEAT, OTHER_SEAT], TEN_SIX_SHOE);
    const betting = chipLayout(publicView(table.bet(SEAT).view));

    const locked = chipLayout(publicView(table.bet(OTHER_SEAT).view));

    const stacks = (layout: typeof betting) =>
      [...layout].filter(([key]) => key.startsWith("stack:"));
    expect(stacks(locked).filter(([key]) => betting.has(key))).toEqual(
      stacks(betting),
    );
  });

  it("adds an insurance stack once insurance is taken", () => {
    const table = messageTable([SEAT], ACE_UP_SHOE);
    const offered = table.act({ type: "bet", amountCents: BET_CENTS });

    const closed = table.act({ type: "insurance", take: true });

    expect([
      chipKeys(offered).some((key) => key.startsWith("insurance:")),
      chipKeys(closed).some((key) => key.startsWith("insurance:")),
    ]).toEqual([false, true]);
  });
});

describe("chips through the timeline", () => {
  it("sends a lost hand's chips into their own denomination's trough", () => {
    const { table, timeline } = dealt(TEN_SIX_SHOE);
    const bet = timeline.frameFor(`stack:${SEAT}:0:0`);
    const betSlot = bet?.slot;

    timeline.receive(table.act({ type: "hit" }), LATER_MS);
    const steps = chipFrames(timeline, LATER_MS, LATER_MS * 2);

    const lastShown = steps
      .flat()
      .filter((frame) => frame.slot === betSlot && frame.visible)
      .at(-1);
    // The slot frees as the chip arrives, so its last frame is a step short.
    const tray = trayPose(chipDenomination(bet?.layer ?? -1), 0);
    expect(
      Math.hypot(
        (lastShown?.pose.x ?? 0) - tray.x,
        (lastShown?.pose.z ?? 0) - tray.z,
      ),
    ).toBeLessThan(0.05);
  });

  it("frees a lost hand's chip slots once they reach the tray", () => {
    const { table, timeline } = dealt(TEN_SIX_SHOE);
    const slots = stackSlots(timeline);

    timeline.receive(table.act({ type: "hit" }), LATER_MS);
    const lastFrames = new Map(
      chipFrames(timeline, LATER_MS, LATER_MS * 2)
        .flat()
        .filter(({ slot }) => slots.has(slot))
        .map((frame) => [frame.slot, frame.visible]),
    );

    expect([...lastFrames.values()]).toEqual([...slots].map(() => false));
  });

  it("pays a won hand a stack worth its net beside the bet", () => {
    const { table, timeline, bet: betMessage } = dealt(TEN_SIX_SHOE);
    const bet = chipStack(BET_CENTS);
    const before = purseSlots(timeline, betMessage);

    const stand = table.act({ type: "stand" });
    timeline.receive(stand, LATER_MS);
    const purse = new Set([...before, ...purseSlots(timeline, stand)]);
    const steps = chipFrames(timeline, LATER_MS, LATER_MS * 2, purse);

    // An even-money win pays the bet again.
    expect(mostChipsShown(steps)).toBe(bet.length * 2);
  });

  it("pays in the net's denominations", () => {
    const { table, timeline, bet } = dealt(TEN_SIX_SHOE);
    const before = new Set([
      ...stackSlots(timeline),
      ...purseSlots(timeline, bet),
    ]);

    const stand = table.act({ type: "stand" });
    timeline.receive(stand, LATER_MS);
    const skipped = new Set([...before, ...purseSlots(timeline, stand)]);
    const payoutLayers = new Set(
      chipFrames(timeline, LATER_MS, LATER_MS * 2, skipped)
        .flat()
        .filter((frame) => frame.visible)
        .map((frame) => frame.layer),
    );

    expect(payoutLayers).toEqual(
      new Set(chipStack(BET_CENTS).map(chipLayerIndex)),
    );
  });

  it("brings a bet's chips in before the deal", () => {
    const table = messageTable([SEAT], TEN_SIX_SHOE);
    const timeline = createTimeline({ onWake: () => undefined });
    timeline.receive(table.snapshot(), 0);
    const bet = table.act({ type: "bet", amountCents: BET_CENTS });

    timeline.receive(bet, 0);
    timeline.advance(0);

    expect(timeline.frameFor(`stack:${SEAT}:0:0`)?.pose).not.toEqual(
      chipLayout(publicView(bet.view)).get(`stack:${SEAT}:0:0`)?.pose,
    );
  });
});

describe("the purse through the timeline", () => {
  it("takes a bet off the top of the purse", () => {
    const table = messageTable([SEAT], TEN_SIX_SHOE);
    const before = chipKeys(table.snapshot());

    const after = new Set(
      chipKeys(table.act({ type: "bet", amountCents: FIFTY_CREDITS_CENTS })),
    );

    expect(
      before.filter((key) => key.startsWith("purse:") && !after.has(key)),
    ).toEqual([`purse:${SEAT}:50:19`]);
  });

  it("takes a bet's chips off the top of the purse", () => {
    const table = messageTable([SEAT], TEN_SIX_SHOE);
    const timeline = createTimeline({ onWake: () => undefined });
    const snapshot = table.snapshot();
    timeline.receive(snapshot, 0);
    const top = chipLayout(publicView(snapshot.view)).get(
      `purse:${SEAT}:50:19`,
    );

    timeline.receive(
      table.act({ type: "bet", amountCents: FIFTY_CREDITS_CENTS }),
      0,
    );
    timeline.advance(0);

    expect(timeline.frameFor(`stack:${SEAT}:0:0`)?.pose).toEqual(top?.pose);
  });

  it("puts a pushed bet back on top of its column", () => {
    const table = messageTable([SEAT], PUSH_SHOE);
    const timeline = createTimeline({ onWake: () => undefined });
    timeline.receive(table.snapshot(), 0);
    timeline.receive(
      table.act({ type: "bet", amountCents: FIFTY_CREDITS_CENTS }),
      0,
    );
    timeline.advance(LATER_MS);
    const slot = timeline.frameFor(`stack:${SEAT}:0:0`)?.slot;

    const stand = table.act({ type: "stand" });
    timeline.receive(stand, LATER_MS);
    const lastShown = chipFrames(timeline, LATER_MS, LATER_MS * 2)
      .flat()
      .filter((frame) => frame.slot === slot && frame.visible)
      .at(-1)?.pose;

    // The slot frees as the chip arrives, so its last frame is a step short.
    const top = chipLayout(publicView(stand.view)).get(`purse:${SEAT}:50:19`);
    expect(
      Math.hypot(
        (lastShown?.x ?? 0) - (top?.pose.x ?? 0),
        (lastShown?.y ?? 0) - (top?.pose.y ?? 0),
        (lastShown?.z ?? 0) - (top?.pose.z ?? 0),
      ),
    ).toBeLessThan(0.01);
  });

  it("adds a win to the purse only once its chips are back", () => {
    const { table, timeline, bet } = dealt(TEN_SIX_SHOE);
    const stacks = stackSlots(timeline);
    const before = purseSlots(timeline, bet);

    const stand = table.act({ type: "stand" });
    timeline.receive(stand, LATER_MS);
    const added = new Set(
      [...purseSlots(timeline, stand)].filter((slot) => !before.has(slot)),
    );
    const visible = new Map<number, boolean>();
    const shown = (slots: ReadonlySet<number | undefined>) =>
      [...slots].some((slot) => slot !== undefined && visible.get(slot));
    const overlapping = chipFrames(timeline, LATER_MS, LATER_MS * 2).filter(
      (frames) => {
        for (const frame of frames) {
          visible.set(frame.slot, frame.visible);
        }
        return shown(stacks) && shown(added);
      },
    );

    expect([added.size > 0, overlapping.length]).toEqual([true, 0]);
  });
});

/** What a surrender sends into the rack, less what comes out of it. */
function creditsIntoRack(betCents: number): number {
  const table = messageTable([SEAT], SURRENDER_SHOE);
  const before = publicView(
    table.act({ type: "bet", amountCents: betCents }).view,
  );
  const surrender = table.act({ type: "surrender" });
  const events = surrender.kind === "update" ? surrender.events : [];
  let credits = 0;
  for (const { event, current, next } of layoutSteps(before, events)) {
    const { moves } = choreograph(event, current, next);
    for (const move of moves.filter(({ piece }) => piece === "chip")) {
      const from =
        move.kind === "pass" ? move.from : current.get(move.key)?.pose;
      const to = from && move.path(from).at(-1)?.to;
      if (move.kind === "pass") {
        credits -= chipDenomination(move.layer);
      } else if (move.kind === "leave" && to && to.y < TABLE.feltY) {
        credits += chipDenomination(move.layer);
      }
    }
  }
  return credits;
}

describe("a surrender", () => {
  it("puts chips worth half a split stack into the rack", () => {
    expect(creditsIntoRack(TWENTY_CREDITS_CENTS)).toBe(10);
  });

  it("makes change when the stack doesn't split in half", () => {
    // 30 credits is a 25 and a 5, and no set of them is worth 15.
    expect(creditsIntoRack(THIRTY_CREDITS_CENTS)).toBe(15);
  });
});

/** An update's event of `type`, with the layouts on either side of it. */
function stepTo(
  before: TableMessage,
  update: TableMessage,
  type: ClientEvent["type"],
) {
  const step = layoutSteps(
    publicView(before.view),
    update.kind === "update" ? update.events : [],
  ).find(({ event }) => event.type === type);
  if (step !== undefined) {
    return step;
  }
  throw new Error(`The update has no ${type}`);
}

/** Seat 3 takes insurance, and the dealer turns over a blackjack. */
function insuranceSettled() {
  const table = messageTable([SEAT], DEALER_BLACKJACK_SHOE);
  table.act({ type: "bet", amountCents: BET_CENTS });
  const offered = table.snapshot();
  return stepTo(
    offered,
    table.act({ type: "insurance", take: true }),
    "insuranceSettled",
  );
}

describe("insurance against a dealer blackjack", () => {
  it("takes the insurance chips off the felt when insurance settles", () => {
    const { next } = insuranceSettled();

    expect(
      [...next.keys()].filter((key) => key.startsWith("insurance:")),
    ).toEqual([]);
  });

  it("pays won insurance out of the rack", () => {
    const { event, current, next } = insuranceSettled();

    const paid = choreograph(event, current, next)
      .moves.filter(({ kind }) => kind === "pass")
      .reduce((credits, move) => credits + chipDenomination(move.layer), 0);
    expect(paid).toBe(INSURANCE_WIN_CREDITS);
  });

  it("adds won insurance to the purse only once its chips land", () => {
    const { event, current, next } = insuranceSettled();

    const { moves } = choreograph(event, current, next);
    const purse = moves.filter(
      (move) => move.kind === "enter" && move.key.startsWith("purse:"),
    );
    expect(Math.min(...purse.map(({ delayMs }) => delayMs))).toBeGreaterThan(0);
  });
});

const HUNDRED_CREDITS_CENTS = 10_000;

/** The bets arriving at once, at a table where another seat still has to bet. */
function betsAtOnce(
  bets: ReadonlyArray<readonly [SeatNumber, number]>,
): Timeline {
  const table = messageTable([SEAT, OTHER_SEAT, IDLE_SEAT], []);
  const timeline = createTimeline({ onWake: () => undefined });
  timeline.receive(table.snapshot(), 0);
  for (const [seat, amountCents] of bets) {
    timeline.receive(table.act({ type: "bet", amountCents }, seat), 0);
  }
  return timeline;
}

describe("bets close together", () => {
  it("slide out together from different seats", () => {
    const timeline = betsAtOnce([
      [SEAT, BET_CENTS],
      [OTHER_SEAT, BET_CENTS],
    ]);

    timeline.advance(CHIP_MS);

    const { seats } = timeline.displayed() ?? {};
    expect([seats?.[SEAT]?.betCents, seats?.[OTHER_SEAT]?.betCents]).toEqual([
      BET_CENTS,
      BET_CENTS,
    ]);
  });

  it("keep a changed bet's chips out of the box until the first has landed", () => {
    const timeline = betsAtOnce([
      [SEAT, TWENTY_CREDITS_CENTS],
      [SEAT, HUNDRED_CREDITS_CENTS],
    ]);

    timeline.advance(CHIP_MS - 1);

    expect(timeline.frameFor(`stack:${SEAT}:0:0`)?.visible).toBe(false);
  });

  it("land a changed bet after the first", () => {
    const timeline = betsAtOnce([
      [SEAT, TWENTY_CREDITS_CENTS],
      [SEAT, HUNDRED_CREDITS_CENTS],
    ]);

    timeline.advance(CHIP_MS * 2);

    expect(timeline.displayed()?.seats[SEAT]?.betCents).toBe(
      HUNDRED_CREDITS_CENTS,
    );
  });
});

const FIRST_CARD = "hand:0:0";
const BET: PlayerAction = { type: "bet", amountCents: BET_CENTS };
const BIGGER_BET: PlayerAction = {
  type: "bet",
  amountCents: HUNDRED_CREDITS_CENTS,
};
const WITHDRAWAL: PlayerAction = { type: "withdrawBet" };
const SIT_OUT: PlayerAction = { type: "sitOut" };
const REBET: ReadonlyArray<readonly [SeatNumber, PlayerAction]> = [
  [SEAT, BET],
  [SEAT, WITHDRAWAL],
  [SEAT, BIGGER_BET],
];

/** The actions arriving at once, after OTHER_SEAT's bet has landed, while IDLE_SEAT still has to bet. */
function actionsAtOnce(
  actions: ReadonlyArray<readonly [SeatNumber, PlayerAction]>,
) {
  const table = messageTable([SEAT, OTHER_SEAT, IDLE_SEAT], []);
  const timeline = createTimeline({ onWake: () => undefined });
  timeline.receive(table.snapshot(), 0);
  const before = table.act(BET, OTHER_SEAT);
  timeline.receive(before, 0);
  timeline.advance(LATER_MS);
  const messages = actions.map(([seat, action]) => table.act(action, seat));
  for (const message of messages) {
    timeline.receive(message, LATER_MS);
  }
  return { timeline, before, messages };
}

describe("betting actions close together", () => {
  it.each<[string, ReadonlyArray<readonly [SeatNumber, PlayerAction]>]>([
    [
      "a bet, then a withdrawal",
      [
        [SEAT, BET],
        [OTHER_SEAT, WITHDRAWAL],
      ],
    ],
    [
      "a withdrawal, then a bet",
      [
        [OTHER_SEAT, WITHDRAWAL],
        [SEAT, BET],
      ],
    ],
    [
      "a bet, then a seat sitting out",
      [
        [SEAT, BET],
        [OTHER_SEAT, SIT_OUT],
      ],
    ],
  ])("play at once from different seats: %s", (_name, actions) => {
    const { timeline } = actionsAtOnce(actions);

    timeline.advance(LATER_MS + CHIP_MS);

    const { seats } = timeline.displayed() ?? {};
    expect([seats?.[SEAT]?.betCents, seats?.[OTHER_SEAT]?.betCents]).toEqual([
      BET_CENTS,
      null,
    ]);
  });

  it("don't wait for another seat's queued ones", () => {
    const { timeline } = actionsAtOnce([...REBET, [OTHER_SEAT, BIGGER_BET]]);

    timeline.advance(LATER_MS);

    expect(timeline.frameFor(`stack:${OTHER_SEAT}:0:0`)?.visible).toBe(true);
  });

  it("show an action only once every one before it has landed", () => {
    const { timeline } = actionsAtOnce([...REBET, [OTHER_SEAT, WITHDRAWAL]]);

    timeline.advance(LATER_MS + 3 * CHIP_MS - 1);

    expect(timeline.displayed()?.seats[OTHER_SEAT]?.betCents).toBe(BET_CENTS);
  });

  it("play in order from one seat", () => {
    const { timeline } = actionsAtOnce(REBET);

    const shown = REBET.map((_, index) => {
      timeline.advance(LATER_MS + (index + 1) * CHIP_MS);
      return timeline.displayed()?.seats[SEAT]?.betCents;
    });

    expect(shown).toEqual([BET_CENTS, null, HUNDRED_CREDITS_CENTS]);
  });

  it("leave one seat's chips where the last one puts them", () => {
    const { timeline, before, messages } = actionsAtOnce(REBET);
    const events = messages.flatMap((message) =>
      message.kind === "update" ? message.events : [],
    );
    const layout = layoutSteps(publicView(before.view), events).at(-1)?.next;

    timeline.advance(2 * LATER_MS);

    const chips = [...(layout ?? [])].filter(([key]) => key !== "shoe");
    expect(chips.map(([key]) => [key, timeline.frameFor(key)?.pose])).toEqual(
      chips.map(([key, { pose }]) => [key, pose]),
    );
  });

  it("hold the deal until the longest has ended", () => {
    const table = messageTable([SEAT, OTHER_SEAT], WIN_THEN_LOSS_SHOE);
    const timeline = createTimeline({ onWake: () => undefined });
    timeline.receive(table.snapshot(), 0);
    for (const [seat, action] of [...REBET, [OTHER_SEAT, BET] as const]) {
      timeline.receive(table.act(action, seat), 0);
    }

    const dealtAt = [CHIP_MS, 3 * CHIP_MS - 1, 3 * CHIP_MS].find((now) => {
      timeline.advance(now);
      return timeline.frameFor(FIRST_CARD)?.visible;
    });

    expect(dealtAt).toBe(3 * CHIP_MS);
  });
});

describe("a win settling before a quicker loss", () => {
  it("starts the next bet only once the win's chips are back", () => {
    const table = messageTable([SEAT, OTHER_SEAT], WIN_THEN_LOSS_SHOE);
    const timeline = createTimeline({ onWake: () => undefined });
    timeline.receive(table.snapshot(), 0);
    const bet = { type: "bet", amountCents: BET_CENTS } as const;
    timeline.receive(table.act(bet, SEAT), 0);
    timeline.receive(table.act(bet, OTHER_SEAT), 0);
    timeline.advance(LATER_MS);
    const won = stackSlots(timeline);
    timeline.receive(table.act({ type: "stand" }, SEAT), LATER_MS);
    timeline.receive(table.act({ type: "stand" }, OTHER_SEAT), LATER_MS);
    timeline.receive(table.act(bet, SEAT), LATER_MS);
    const next = timeline.frameFor(`stack:${SEAT}:0:0`)?.slot;

    let wonLandedMs = 0;
    let nextShownMs = Number.POSITIVE_INFINITY;
    for (let now = LATER_MS; now <= LATER_MS * 2; now += STEP_MS) {
      timeline.advance(now);
      for (const frame of timeline.changedInstances()) {
        if (frame.piece === "chip" && won.has(frame.slot)) {
          wonLandedMs = now;
        }
        if (frame.piece === "chip" && frame.slot === next && frame.visible) {
          nextShownMs = Math.min(nextShownMs, now);
        }
      }
    }

    expect(nextShownMs).toBeGreaterThanOrEqual(wonLandedMs);
  });
});

// 99 credits at a 100-credit table: broke, with a purse of chips left.
const HIGH_MINIMUM = { minBetCents: 10_000 } as const;
const SHORT_OF_MINIMUM_CENTS = 9900;

/** The credit's step, from a seat holding `balanceCents` to a marker more. */
function creditStep(table: {
  rules?: { minBetCents: number };
  balanceCents: number;
}) {
  const tableOf = messageTable([SEAT], TEN_SIX_SHOE, table);
  const before = publicView(tableOf.snapshot().view);
  const credit = tableOf.credit(MARKER_CENTS);
  if (credit.kind !== "update") {
    throw new Error("A credit sends an update");
  }
  const [step] = layoutSteps(before, credit.events);
  if (step === undefined) {
    throw new Error("A credit emits an event");
  }
  return { ...step, credited: credit };
}

function isPurseChip(key: string): boolean {
  return key.startsWith(`purse:${SEAT}:`);
}

function isAtTray(pose: { x: number; y: number; z: number }, layer: number) {
  const denomination = chipDenomination(layer);
  return Array.from({ length: RACK_PLACES }, (_, place) =>
    trayPose(denomination, place),
  ).some(
    (tray) =>
      Math.hypot(tray.x - pose.x, tray.y - pose.y, tray.z - pose.z) < 1e-9,
  );
}

describe("a credit", () => {
  it("breaks the new balance as a new seat's purse", () => {
    const { next, credited } = creditStep({ balanceCents: 0 });

    expect([...next.keys()].filter(isPurseChip)).toEqual(
      chipKeys(credited).filter(isPurseChip),
    );
  });

  it("brings its chips out of the rack", () => {
    const { event, current, next } = creditStep({ balanceCents: 0 });

    const { moves } = choreograph(event, current, next);

    const starts = moves.flatMap((move) =>
      move.kind === "enter" && isPurseChip(move.key)
        ? [isAtTray(move.from, move.layer)]
        : [],
    );
    expect(new Set(starts)).toEqual(new Set([true]));
  });

  it("sends the chips its fresh break doesn't hold into the rack", () => {
    const { event, current, next } = creditStep({
      rules: HIGH_MINIMUM,
      balanceCents: SHORT_OF_MINIMUM_CENTS,
    });
    const traded = new Set(
      [...current.keys()].filter((key) => isPurseChip(key) && !next.has(key)),
    );

    const { moves } = choreograph(event, current, next);

    const ends = moves.flatMap((move) => {
      if (!("key" in move) || !traded.has(move.key)) {
        return [];
      }
      const from = current.get(move.key);
      if (from === undefined || move.kind === "enter") {
        return [];
      }
      const segments = move.path(from.pose);
      return [isAtTray(segments.at(-1)?.to ?? from.pose, from.layer)];
    });
    expect(ends.length > 0 && ends.every(Boolean)).toBe(true);
  });
});
