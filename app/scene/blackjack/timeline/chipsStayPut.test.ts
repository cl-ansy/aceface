import { describe, expect, it } from "vitest";

import { publicView } from "@aceface/engine/blackjack";
import type { Hand } from "@aceface/engine/blackjack";

import type { TableMessage } from "@/connection/blackjack";
import type { ChipKey, PieceKey } from "@/scene/blackjack/pieces/layout";
import type { PieceTarget } from "@/scene/common/timeline/moves";
import { choreograph } from "@/scene/blackjack/timeline/choreography";
import type { InstanceFrame } from "@/scene/common/timeline/instancePool";
import { layoutSteps, messageTable } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import type { Timeline } from "@/scene/blackjack/timeline/timeline";
import { chipLayerIndex } from "@/scene/common/meshes/chipModel";

const SEAT = 3;
const LATER_MS = 60_000;
const THOUSAND_CREDITS_CENTS = 100_000;
const HUNDRED_CREDITS_CENTS = 10_000;
const TEN_THOUSAND_CREDITS_CENTS = 1_000_000;
// 4,999 credits takes 17 chips, past RACK_PLACES.
const AWKWARD_BET_CENTS = 499_900;
const FIVE_CREDITS_CENTS = 500;
const TWENTY_CREDITS_CENTS = 2000;
const OTHER_SEAT = 5;
// An ace and a king against the dealer's 7 and 9: a blackjack paying 3:2.
const BLACKJACK_SHOE: Hand = ["SA", "D7", "SK", "C9"];
const THOUSAND_LAYER = chipLayerIndex(1000);
// 10-6 against the dealer's 7 up and 8 in the hole, then a king: a stand wins.
const WIN_SHOE: Hand = ["ST", "D7", "H6", "C8", "SK"];
// 10-7 against the dealer's 10 up and 7 in the hole: a push on a stand.
const PUSH_SHOE: Hand = ["ST", "DT", "H7", "C7"];
// Thirty 10,000 chips in two columns.
const THREE_HUNDRED_THOUSAND_CREDITS_CENTS = 30_000_000;
const QUARTER_MILLION_CREDITS_CENTS = 25_000_000;
// Fifty 10,000 chips, past the forty two stacks draw.
const HALF_MILLION_CREDITS_CENTS = 50_000_000;
const SIX_HUNDRED_THOUSAND_CREDITS_CENTS = 60_000_000;
// 10-6 against the dealer's 10 up and 9 in the hole: a stand loses.
const LOSS_SHOE: Hand = ["ST", "DT", "H6", "C9"];
/** Seat 3 starts with 20 fifties and bets all 1,000 credits. */
function thousandBet(shoe: Hand) {
  const table = messageTable([SEAT], shoe);
  const timeline = createTimeline({ onWake: () => undefined });
  const messages: Array<TableMessage> = [
    table.snapshot(),
    table.act({ type: "bet", amountCents: THOUSAND_CREDITS_CENTS }),
  ];
  for (const message of messages) {
    timeline.receive(message, 0);
  }
  timeline.advance(LATER_MS);
  return { table, timeline, messages };
}

/** Seat 3's 1,000 bet stands and settles. */
function settled(shoe: Hand) {
  const { table, timeline, messages } = thousandBet(shoe);
  const stand = table.act({ type: "stand" });
  messages.push(stand);
  timeline.receive(stand, LATER_MS);
  timeline.advance(LATER_MS * 2);
  return { timeline, messages };
}

function layerAt(timeline: Timeline, key: ChipKey): number | undefined {
  return timeline.frameFor(key)?.layer;
}

/** Every chip a timeline shows, by where it rests and its value, in a fixed order. */
function shownChips(timeline: Timeline): ReadonlyArray<string> {
  timeline.redrawAll();
  timeline.advance(LATER_MS * 3);
  return timeline
    .changedInstances()
    .filter(({ piece, visible }) => piece === "chip" && visible)
    .map(
      ({ pose, layer }: InstanceFrame) =>
        `${pose.x.toFixed(6)},${pose.y.toFixed(6)},${pose.z.toFixed(6)}:${layer}`,
    )
    .toSorted();
}

describe("a 1,000 bet from 20 fifties", () => {
  it("stands in the box as one 1,000 chip", () => {
    const { timeline } = thousandBet(WIN_SHOE);

    expect([
      layerAt(timeline, `stack:${SEAT}:0:0`),
      layerAt(timeline, `stack:${SEAT}:0:1`),
    ]).toEqual([THOUSAND_LAYER, undefined]);
  });

  it("comes back from a win as two 1,000 chips", () => {
    const { timeline } = settled(WIN_SHOE);

    expect([
      layerAt(timeline, `purse:${SEAT}:1000:0`),
      layerAt(timeline, `purse:${SEAT}:1000:1`),
      layerAt(timeline, `purse:${SEAT}:1000:2`),
      layerAt(timeline, `purse:${SEAT}:50:0`),
    ]).toEqual([THOUSAND_LAYER, THOUSAND_LAYER, undefined, undefined]);
  });

  it("comes back from a push as its own 1,000 chip", () => {
    const { timeline } = settled(PUSH_SHOE);

    expect([
      layerAt(timeline, `purse:${SEAT}:1000:0`),
      layerAt(timeline, `purse:${SEAT}:1000:1`),
      layerAt(timeline, `purse:${SEAT}:50:0`),
    ]).toEqual([THOUSAND_LAYER, undefined, undefined]);
  });
});

/** Each event of the updates, with the layouts either side of it and its moves. */
function choreographed(
  snapshot: TableMessage,
  updates: ReadonlyArray<TableMessage>,
) {
  return layoutSteps(
    publicView(snapshot.view),
    updates.flatMap((update) =>
      update.kind === "update" ? update.events : [],
    ),
  ).map((step) => ({
    ...step,
    moves: choreograph(step.event, step.current, step.next).moves,
  }));
}

describe("a 100 bet in place of a 20 bet", () => {
  it("sends the box's chip off before another takes its key", () => {
    const table = messageTable([SEAT, OTHER_SEAT], WIN_SHOE);
    const snapshot = table.snapshot();
    const updates = [
      table.act({ type: "bet", amountCents: TWENTY_CREDITS_CENTS }),
      table.act({ type: "bet", amountCents: HUNDRED_CREDITS_CENTS }),
    ];

    const replaced = choreographed(snapshot, updates).at(-1);
    const kinds = replaced?.moves.flatMap((move) =>
      "key" in move && move.key === `stack:${SEAT}:0:0` ? [move.kind] : [],
    );

    expect(kinds).toEqual(["leave", "enter"]);
  });
});

/** The purse's credits after each round of seat 3's updates, from its snapshot. */
function purseCreditsAfterRounds(
  snapshot: TableMessage,
  updates: ReadonlyArray<TableMessage>,
): ReadonlyArray<number> {
  return layoutSteps(
    publicView(snapshot.view),
    updates.flatMap((update) =>
      update.kind === "update" ? update.events : [],
    ),
  ).flatMap(({ event, next }) =>
    event.type === "roundEnded"
      ? [
          [...next.keys()]
            .filter((key) => key.startsWith(`purse:${SEAT}:`))
            .reduce((sum, key) => sum + Number(key.split(":")[2]), 0),
        ]
      : [],
  );
}

describe("a purse after a round", () => {
  it("holds every credit of a win on a bet past a stack's chips", () => {
    const table = messageTable([SEAT], WIN_SHOE, {
      balanceCents: TEN_THOUSAND_CREDITS_CENTS,
    });
    const snapshot = table.snapshot();
    const updates = [
      table.act({ type: "bet", amountCents: AWKWARD_BET_CENTS }),
      table.act({ type: "stand" }),
    ];

    expect(purseCreditsAfterRounds(snapshot, updates)).toEqual([14_999]);
  });

  it("gets back the half credits of two blackjacks", () => {
    const table = messageTable([SEAT], [...BLACKJACK_SHOE, ...BLACKJACK_SHOE]);
    const snapshot = table.snapshot();
    const bet = { type: "bet", amountCents: FIVE_CREDITS_CENTS } as const;
    const updates = [table.act(bet), table.act(bet)];

    expect(purseCreditsAfterRounds(snapshot, updates).at(-1)).toBe(1015);
  });
});

describe("purses on two clients", () => {
  it("are the same chips when both are fed the same messages", () => {
    const { timeline, messages } = settled(WIN_SHOE);
    const other = createTimeline({ onWake: () => undefined });
    for (const message of messages) {
      other.receive(message, 0);
    }

    expect(shownChips(other)).toEqual(shownChips(timeline));
  });

  it("fall back to the starting purse after a reconnect", () => {
    const { messages } = settled(WIN_SHOE);
    const last = messages.at(-1);
    const reconnected = createTimeline({ onWake: () => undefined });
    if (last) {
      reconnected.receive({ kind: "snapshot", view: last.view }, 0);
    }

    // 2,000 credits start as 20 hundreds.
    expect(layerAt(reconnected, `purse:${SEAT}:100:19`)).toBe(
      chipLayerIndex(100),
    );
  });
});

/** The credits of the seat's chips with `prefix` in a layout. */
function creditsOf(
  layout: ReadonlyMap<PieceKey, PieceTarget>,
  prefix: string,
): number {
  return [...layout.keys()]
    .filter((key) => key.startsWith(`${prefix}:${SEAT}:`))
    .reduce((sum, key) => sum + Number(key.split(":")[2]), 0);
}

/** The steps of a bet from a balance, played out to a loss. */
function lostBet(balanceCents: number, betCents: number) {
  const table = messageTable([SEAT], LOSS_SHOE, { balanceCents });
  const snapshot = table.snapshot();
  const updates = [
    table.act({ type: "bet", amountCents: betCents }),
    table.act({ type: "stand" }),
  ];
  return choreographed(snapshot, updates);
}

function betStep(steps: ReturnType<typeof lostBet>) {
  const step = steps.find(({ event }) => event.type === "betPlaced");
  if (step === undefined) {
    throw new Error("The bet made no event");
  }
  return step;
}

describe("a bet past a stack's chips", () => {
  it("stands whole in the box in two stacks", () => {
    const { next } = betStep(
      lostBet(
        THREE_HUNDRED_THOUSAND_CREDITS_CENTS,
        QUARTER_MILLION_CREDITS_CENTS,
      ),
    );

    const boxChips = [...next.keys()].filter((key) =>
      key.startsWith(`stack:${SEAT}:`),
    );

    expect(boxChips).toHaveLength(25);
  });

  it("leaves the purse holding its balance once the bet's made", () => {
    const { next } = betStep(
      lostBet(SIX_HUNDRED_THOUSAND_CREDITS_CENTS, HALF_MILLION_CREDITS_CENTS),
    );

    expect(creditsOf(next, "purse")).toBe(100_000);
  });
});
