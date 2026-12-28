import { describe, expect, it } from "vitest";

import { publicView } from "@aceface/engine/blackjack";
import type { Hand, ClientEvent } from "@aceface/engine/blackjack";
import { parseScenario } from "@aceface/engine/blackjack/testing";

import type { TableMessage } from "@/connection/blackjack";
import { TABLE } from "@/lib/table";
import { buildReplay } from "@/dev/replay";
import { MAX_PURSE_CHIPS } from "@/scene/blackjack/pieces/purse";
import { CHIP_GAP, isPurseKey } from "@/scene/blackjack/pieces/layout";
import type { ChipKey, PieceKey } from "@/scene/blackjack/pieces/layout";
import type { PieceTarget } from "@/scene/common/timeline/moves";
import type { Pose } from "@/scene/common/meshes/pose";
import { choreograph } from "@/scene/blackjack/timeline/choreography";
import type { InstanceFrame } from "@/scene/common/timeline/instancePool";
import type { Move } from "@/scene/blackjack/timeline/moves";
import {
  chipsIntoTheRack,
  crowdedAppearances,
  landingsOutOfOrder,
  layoutSteps,
  messageTable,
  rackCrowding,
  seatOverlaps,
  strayLandings,
} from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import type { Timeline } from "@/scene/blackjack/timeline/timeline";
import { CHIP_DIAMETER, chipLayerIndex } from "@/scene/common/meshes/chipModel";

const SEAT = 3;
const LATER_MS = 60_000;
const THOUSAND_CREDITS_CENTS = 100_000;
const FIVE_HUNDRED_CENTS = 50_000;
const HUNDRED_CREDITS_CENTS = 10_000;
const TEN_THOUSAND_CREDITS_CENTS = 1_000_000;
// 4,999 credits takes 17 chips, past RACK_PLACES.
const AWKWARD_BET_CENTS = 499_900;
const FIVE_CREDITS_CENTS = 500;
const TWENTY_CREDITS_CENTS = 2000;
const OTHER_SEAT = 5;
const TWENTY_THOUSAND_CREDITS_CENTS = 2_000_000;
// 20,100 credits start as twenty 1,000s and a 100, so a blackjack's 500
// takes a place the 100 stands in.
const TWENTY_THOUSAND_ONE_HUNDRED_CENTS = 2_010_000;
const ONE_CREDIT_CENTS = 100;
// An ace and a king against the dealer's 7 and 9: a blackjack paying 3:2.
const BLACKJACK_SHOE: Hand = ["SA", "D7", "SK", "C9"];
const STEP_MS = 10;
const THOUSAND_LAYER = chipLayerIndex(1000);
// 10-6 against the dealer's 7 up and 8 in the hole, then a king: a stand wins.
const WIN_SHOE: Hand = ["ST", "D7", "H6", "C8", "SK"];
// 10-7 against the dealer's 10 up and 7 in the hole: a push on a stand.
const PUSH_SHOE: Hand = ["ST", "DT", "H7", "C7"];
const SAME_SPOT = 1e-9;
const NEIGHBOUR_SEAT = 4;
// Thirty 10,000 chips in two columns.
const THREE_HUNDRED_THOUSAND_CREDITS_CENTS = 30_000_000;
const QUARTER_MILLION_CREDITS_CENTS = 25_000_000;
// Fifty 10,000 chips, past the forty two stacks draw.
const HALF_MILLION_CREDITS_CENTS = 50_000_000;
const SIX_HUNDRED_THOUSAND_CREDITS_CENTS = 60_000_000;
// 6-5 against the dealer's 9 up and 10 in the hole, doubled onto a 2: 13
// loses to 19.
const DOUBLED_LOSS_SHOE: Hand = ["S6", "D9", "H5", "CT", "S2"];
// 10-6 against the dealer's 10 up and 9 in the hole: a stand loses.
const LOSS_SHOE: Hand = ["ST", "DT", "H6", "C9"];
// 6-5 against the dealer's 7 up and 10 in the hole, doubled onto a 10: 21
// beats 17.
const DOUBLED_WIN_SHOE: Hand = ["S6", "D7", "H5", "CT", "ST"];
/**
 * Events that bring chips back to a purse or colour it up. A bet changes
 * its purse's chips in place instead.
 */
const COMING_HOME: ReadonlySet<ClientEvent["type"]> = new Set([
  "betWithdrawn",
  "handSettled",
  "insuranceSettled",
  "roundEnded",
]);
const SCENARIO_PATH = /^\/docs\/scenarios\/(.+)\.json$/;

const SCENARIOS = Object.entries(
  import.meta.glob<string>("/docs/scenarios/*.json", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
).map(([path, json]) =>
  parseScenario(JSON.parse(json), SCENARIO_PATH.exec(path)?.[1] ?? path),
);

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

/** Seat 3, starting with 20 fifties, bets `amountCents`: the bet's event, its layouts and its moves. */
function betFromFifties(amountCents: number) {
  const table = messageTable([SEAT], WIN_SHOE);
  const snapshot = table.snapshot();
  const bet = table.act({ type: "bet", amountCents });
  const placed = choreographed(snapshot, [bet]).find(
    ({ event }) => event.type === "betPlaced",
  );
  if (placed === undefined) {
    throw new Error("The bet made no betPlaced event");
  }
  return placed;
}

describe("a 1,000 bet from 20 fifties", () => {
  it("sends no chip into the rack", () => {
    const { moves, current } = betFromFifties(THOUSAND_CREDITS_CENTS);

    expect(chipsIntoTheRack(moves, current, SEAT)).toEqual([]);
  });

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

describe("a 100 bet from 20 fifties", () => {
  it("sends no chip into the rack", () => {
    const { moves, current } = betFromFifties(HUNDRED_CREDITS_CENTS);

    expect(chipsIntoTheRack(moves, current, SEAT)).toEqual([]);
  });
});

/** Seat 3 has won a 1,000 bet, so its purse is two 1,000 chips, and bets 500 at LATER_MS * 3. */
function fiveHundredAfterAWin() {
  const round: Hand = [...WIN_SHOE];
  const table = messageTable([SEAT], [...round, ...round]);
  const timeline = createTimeline({ onWake: () => undefined });
  timeline.receive(table.snapshot(), 0);
  timeline.receive(
    table.act({ type: "bet", amountCents: THOUSAND_CREDITS_CENTS }),
    0,
  );
  timeline.receive(table.act({ type: "stand" }), LATER_MS);
  timeline.advance(LATER_MS * 2);
  const topThousand = timeline.frameFor(`purse:${SEAT}:1000:1`)?.pose;
  timeline.receive(
    table.act({ type: "bet", amountCents: FIVE_HUNDRED_CENTS }),
    LATER_MS * 3,
  );
  return { timeline, topThousand };
}

describe("a 500 bet from two 1,000 chips", () => {
  it("slides off the purse's top chip at once", () => {
    const { timeline, topThousand } = fiveHundredAfterAWin();

    timeline.advance(LATER_MS * 3);

    expect(timeline.frameFor(`stack:${SEAT}:0:0`)?.pose).toEqual(topThousand);
  });

  it("sends no chip into the rack", () => {
    const { timeline } = fiveHundredAfterAWin();

    const sunk = [];
    for (let now = LATER_MS * 3; now <= LATER_MS * 4; now += STEP_MS) {
      timeline.advance(now);
      sunk.push(
        ...timeline
          .changedInstances()
          .filter(
            ({ piece, visible, pose }) =>
              piece === "chip" && visible && pose.y < TABLE.feltY,
          ),
      );
    }

    expect(sunk).toEqual([]);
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

/** Seat 3 bets 1,000 and then 500 instead while seat 5 is still to bet. */
function smallerBetOverAThousand() {
  const table = messageTable([SEAT, OTHER_SEAT], WIN_SHOE, {
    balanceCents: TWENTY_THOUSAND_CREDITS_CENTS,
  });
  const snapshot = table.snapshot();
  const thousand = table.act({
    type: "bet",
    amountCents: THOUSAND_CREDITS_CENTS,
  });
  const fiveHundred = table.act({
    type: "bet",
    amountCents: FIVE_HUNDRED_CENTS,
  });
  const steps = choreographed(snapshot, [thousand, fiveHundred]);
  const replaced = steps.at(-1);
  if (replaced === undefined) {
    throw new Error("The 500 bet made no event");
  }
  return replaced;
}

describe("a 500 bet in place of a 1,000 bet", () => {
  it("lands no chip coming home on a chip standing in the purse", () => {
    const { moves, current, next } = smallerBetOverAThousand();

    expect(strayLandings(moves, current, next)).toEqual([]);
  });

  it("shows the 500 where the 1,000 stood in the box", () => {
    const { moves, current } = smallerBetOverAThousand();
    const box = `stack:${SEAT}:0:0`;

    const entering = moves.find(
      (move) => move.kind === "enter" && move.key === box,
    );

    expect(entering?.kind === "enter" && entering.from).toEqual(
      current.get(box)?.pose,
    );
  });
});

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

describe("new purse chips", () => {
  it("show up clear of the chips a blackjack moves over", () => {
    const table = messageTable([SEAT], BLACKJACK_SHOE, {
      balanceCents: TWENTY_THOUSAND_ONE_HUNDRED_CENTS,
    });
    const snapshot = table.snapshot();
    const updates = [
      table.act({ type: "bet", amountCents: THOUSAND_CREDITS_CENTS }),
    ];

    const crowded = choreographed(snapshot, updates).flatMap(
      ({ moves, current }) => crowdedAppearances(moves, current),
    );

    expect(crowded).toEqual([]);
  });

  it("show up clear of the 500s a 1-credit bet moves over", () => {
    const table = messageTable([SEAT], WIN_SHOE, {
      balanceCents: TEN_THOUSAND_CREDITS_CENTS,
    });
    const snapshot = table.snapshot();
    const updates = [table.act({ type: "bet", amountCents: ONE_CREDIT_CENTS })];

    const crowded = choreographed(snapshot, updates).flatMap(
      ({ moves, current }) => crowdedAppearances(moves, current),
    );

    expect(crowded).toEqual([]);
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

function isSameSpot(a: Pose, b: Pose): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < SAME_SPOT;
}

/** Where each chip move starts and ends, with its value. */
function chipEnds(
  moves: ReadonlyArray<Move>,
  current: ReadonlyMap<PieceKey, PieceTarget>,
): ReadonlyArray<{
  readonly move: Move;
  readonly from: Pose | undefined;
  readonly to: Pose | undefined;
}> {
  return moves.flatMap((move) => {
    if (move.piece !== "chip") {
      return [];
    }
    const from =
      move.kind === "enter" || move.kind === "pass"
        ? move.from
        : current.get(move.key)?.pose;
    const to = from && (move.path(from).at(-1)?.to ?? from);
    return [{ move, from, to }];
  });
}

/**
 * The chips that change value where they stand in one event: a chip shown
 * in place with no chip of its value landing there, or taken away in place
 * with no chip of its value moving off from there.
 */
function recoloured(
  moves: ReadonlyArray<Move>,
  current: ReadonlyMap<PieceKey, PieceTarget>,
): ReadonlyArray<string> {
  const ends = chipEnds(moves, current);
  return ends.flatMap(({ move, from, to }) => {
    if (from === undefined || to === undefined || move.path(from).length > 0) {
      return [];
    }
    const partner =
      move.kind === "enter"
        ? ends.some(
            (other) =>
              other.move !== move &&
              other.move.layer === move.layer &&
              other.to !== undefined &&
              isSameSpot(other.to, from),
          )
        : ends.some(
            (other) =>
              other.move !== move &&
              other.move.kind === "enter" &&
              other.move.layer === move.layer &&
              other.from !== undefined &&
              isSameSpot(other.from, from),
          );
    return partner || !("key" in move) || move.key === "shoe"
      ? []
      : [`${move.kind} ${move.key}`];
  });
}

describe.each(SCENARIOS)("chips over $id", (scenario) => {
  const variants = scenario.cases.map(({ variant }) => variant);

  /** Every event of a variant, with the layouts either side of it. */
  function steps(variant: string) {
    const replay = buildReplay(scenario, variant);
    return layoutSteps(
      publicView(replay.snapshot),
      replay.steps.flatMap(({ events }) => events),
    );
  }

  it.each(variants)(
    "never change value where they stand as chips come home in %s",
    (variant) => {
      const changed = steps(variant).flatMap(({ event, current, next }) =>
        COMING_HOME.has(event.type)
          ? recoloured(choreograph(event, current, next).moves, current)
          : [],
      );

      expect(changed).toEqual([]);
    },
  );

  it.each(variants)(
    `leave no purse past ${MAX_PURSE_CHIPS} chips after a round in %s`,
    (variant) => {
      const oversize = steps(variant).flatMap(({ event, next }) => {
        if (event.type !== "roundEnded") {
          return [];
        }
        const purses = Map.groupBy(
          [...next.keys()].filter(isPurseKey),
          (key) => key.split(":")[1],
        );
        return [...purses.values()].filter(
          (keys) => keys.length > MAX_PURSE_CHIPS,
        );
      });

      expect(oversize).toEqual([]);
    },
  );
});

describe("a purse making change", () => {
  it("keeps clear of its neighbour's when two seats of thirty 10,000s bet 1 each", () => {
    const table = messageTable([SEAT, NEIGHBOUR_SEAT], WIN_SHOE, {
      balanceCents: THREE_HUNDRED_THOUSAND_CREDITS_CENTS,
    });
    const snapshot = table.snapshot();
    const updates = [
      table.act({ type: "bet", amountCents: ONE_CREDIT_CENTS }),
      table.act({ type: "bet", amountCents: ONE_CREDIT_CENTS }, NEIGHBOUR_SEAT),
    ];

    const overlapping = choreographed(snapshot, updates).flatMap(({ next }) =>
      seatOverlaps(next),
    );

    expect(overlapping).toEqual([]);
  });
});

describe("chips coming home from a win past RACK_PLACES chips", () => {
  // The last of the payout wait for a place in the rack, and land after the bet.
  it("land from the bottom of each column up", () => {
    const table = messageTable([SEAT], WIN_SHOE, {
      balanceCents: SIX_HUNDRED_THOUSAND_CREDITS_CENTS,
    });
    const snapshot = table.snapshot();
    const updates = [
      table.act({ type: "bet", amountCents: QUARTER_MILLION_CREDITS_CENTS }),
      table.act({ type: "stand" }),
    ];

    const outOfOrder = choreographed(snapshot, updates).flatMap(
      ({ moves, current, next }) => landingsOutOfOrder(moves, current, next),
    );

    expect(outOfOrder).toEqual([]);
  });
});

describe("a doubled 4,999 loss", () => {
  it("sends no two chips into one rack place at once", () => {
    const table = messageTable([SEAT], DOUBLED_LOSS_SHOE, {
      balanceCents: TEN_THOUSAND_CREDITS_CENTS,
    });
    const snapshot = table.snapshot();
    const updates = [
      table.act({ type: "bet", amountCents: AWKWARD_BET_CENTS }),
      table.act({ type: "double" }),
    ];

    const crowded = choreographed(snapshot, updates).flatMap(
      ({ moves, current }) => rackCrowding(moves, current),
    );

    expect(crowded).toEqual([]);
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

/**
 * How near across the felt a bet's payout waits to any of the bet's chips,
 * once it's won by `action`.
 */
function payoutClearance(
  betCents: number,
  shoe: Hand,
  action: "stand" | "double",
) {
  const table = messageTable([SEAT], shoe, {
    balanceCents: SIX_HUNDRED_THOUSAND_CREDITS_CENTS,
  });
  const snapshot = table.snapshot();
  const updates = [
    table.act({ type: "bet", amountCents: betCents }),
    table.act({ type: action }),
  ];
  const paid = choreographed(snapshot, updates).find(
    ({ event }) => event.type === "handSettled",
  );
  if (paid === undefined) {
    throw new Error("The hand never settled");
  }
  const bet = [...paid.current].flatMap(([key, { pose }]) =>
    key.startsWith(`stack:${SEAT}:`) ? [pose] : [],
  );
  const waiting = paid.moves.flatMap((move) =>
    move.kind === "pass" ? (restOf(move) ?? []) : [],
  );
  if (waiting.length === 0) {
    throw new Error("The win paid no chips");
  }
  const gaps = waiting.flatMap((payout) =>
    bet.map((chip) => Math.hypot(payout.x - chip.x, payout.z - chip.z)),
  );
  return { betChips: bet.length, nearest: Math.min(...gaps) };
}

/** Where a payout's chip waits beside the bet: the pose its path holds. */
function restOf(move: Move & { readonly kind: "pass" }): Pose | undefined {
  const poses = move.path(move.from).map(({ to }) => to);
  return poses.find((pose, index) => pose === poses[index + 1]);
}

describe("a bet of one stack", () => {
  it("is paid right beside it", () => {
    const { nearest } = payoutClearance(
      THOUSAND_CREDITS_CENTS,
      WIN_SHOE,
      "stand",
    );

    expect(nearest).toBeCloseTo(CHIP_DIAMETER + CHIP_GAP);
  });

  it("is paid right beside it once doubled", () => {
    const { nearest } = payoutClearance(
      THOUSAND_CREDITS_CENTS,
      DOUBLED_WIN_SHOE,
      "double",
    );

    expect(nearest).toBeCloseTo(CHIP_DIAMETER + CHIP_GAP);
  });
});

describe("a bet past a stack's chips", () => {
  it("is paid clear of its own chips", () => {
    const { betChips, nearest } = payoutClearance(
      QUARTER_MILLION_CREDITS_CENTS,
      WIN_SHOE,
      "stand",
    );

    expect(betChips).toBe(25);
    expect(nearest).toBeGreaterThanOrEqual(CHIP_DIAMETER);
  });

  it("is paid clear of its own chips once doubled", () => {
    const { betChips, nearest } = payoutClearance(
      QUARTER_MILLION_CREDITS_CENTS,
      DOUBLED_WIN_SHOE,
      "double",
    );

    expect(betChips).toBe(50);
    expect(nearest).toBeGreaterThanOrEqual(CHIP_DIAMETER);
  });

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

  it("moves no purse chip when the round it lost ends", () => {
    const steps = lostBet(
      SIX_HUNDRED_THOUSAND_CREDITS_CENTS,
      HALF_MILLION_CREDITS_CENTS,
    );
    const end = steps.find(({ event }) => event.type === "roundEnded");

    const purseMoves = (end?.moves ?? []).filter(
      (move) => "key" in move && isPurseKey(move.key),
    );

    expect(purseMoves).toEqual([]);
  });
});
