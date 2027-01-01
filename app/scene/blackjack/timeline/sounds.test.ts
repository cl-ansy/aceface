import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SEAT_NUMBERS } from "@aceface/engine/blackjack";
import type { Hand, SeatNumber } from "@aceface/engine/blackjack";

import { CHIP_DENOMINATIONS } from "@/lib/chips";
import type { SoundName } from "@/audio/sounds";
import type { TableMessage } from "@/connection/blackjack";
import { buildReplay } from "@/dev/replay";
import { RACK_PLACES, trayPose } from "@/scene/blackjack/pieces/rack";
import type { PieceKey } from "@/scene/blackjack/pieces/layout";
import { SCENARIOS } from "@/scene/blackjack/testing/scenarios";
import { createTableSounds } from "@/scene/blackjack/tableSounds";
import { messageTable } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import { HOLE_CARD_SNAP_MS } from "@/scene/blackjack/timeline/timing";
import { FACE_DOWN_ROLL } from "@/scene/common/meshes/pose";
import type { Pose } from "@/scene/common/meshes/pose";
import type { SoundCue } from "@/scene/common/timeline/moves";
import { RESULTS_HOLD_MS } from "@/scene/common/timeline/resultsHold";

type Stakes = { readonly balanceCents: number; readonly amountCents: number };

const SEAT = 3;
const OTHER_SEAT = 5;
const FRAME_MS = 5;
/** Longer than any one message takes to play. */
const LANDED_MS = 10_000;
/** The replay page's default step. */
const REPLAY_STEP_MS = 1500;
const MID_DEAL_MS = 1000;
/** Near enough to a card's stop to sound like it, and nearer than the next card's draw or turn. */
const NEAR_STOP_MS = 40;
const CREDIT_CENTS = 100_000;
/** A purse that can't stand every chip this bet wins, so some go back for change. */
const PAID_IN_CHANGE: Stakes = { balanceCents: 572_500, amountCents: 3000 };
/** How near a chip is to its place in the rack a frame before it lands there. */
const RACK_REACH = 0.05;
// Seat 3 is dealt 10-6 against the dealer's 7 up. It stands, and the dealer breaks or has 17.
const WIN_SHOE: Hand = ["ST", "D7", "H6", "C8", "SK"];
const LOSE_SHOE: Hand = ["ST", "D7", "H6", "CT"];
// Seat 3 is dealt 10-9 against a king up, with a 7 or an ace in the hole.
const PEEK_CLEARS_SHOE: Hand = ["ST", "HK", "D9", "C7"];
const DEALER_BLACKJACK_SHOE: Hand = ["ST", "HK", "D9", "SA"];
// Seven first cards, then the dealer's 7 up, so the deal needs no peek.
const SEVEN_SEAT_SHOE: Hand = ["H2", "H3", "H4", "H5", "H6", "S2", "S3", "D7"];

const DEALT = ["hand:0:0", "dealer:0", "hand:0:1", "dealer:1"] as const;
/** The face-up cards but the last, whose turn would sound like the hole card's. */
const HEARD_TURNING = ["hand:0:0", "dealer:0"] as const;
const HOLE_CARD = "dealer:1";
const BET_CHIP = "stack:3:0:0";
const WATCHED: ReadonlyArray<PieceKey> = [...DEALT, BET_CHIP];

type HeardCue = SoundCue & { readonly at: number };

/** What a frame draws, by key and by the slot that draws it. */
type Frame = {
  readonly at: number;
  readonly keyed: ReadonlyMap<PieceKey, Pose>;
  readonly slots: ReadonlyMap<string, Pose>;
};

/** A piece's pose in each frame, where it's drawn. */
type Motion = ReadonlyArray<{
  readonly at: number;
  readonly pose: Pose | undefined;
}>;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** A table drawn every FRAME_MS, with each cue and frame it gave. */
function heardTable(
  seats: ReadonlyArray<SeatNumber>,
  shoe: Hand,
  balanceCents?: number,
) {
  const table = messageTable(seats, shoe, { balanceCents });
  const cues: Array<HeardCue> = [];
  const calls: Array<ReadonlyArray<SoundName>> = [];
  const frames: Array<Frame> = [];
  let slots: ReadonlyMap<string, Pose> = new Map();
  let now = 0;
  const timeline = createTimeline({
    onWake: () => undefined,
    onCues: (due, at) => {
      calls.push(due.map(({ sound }) => sound));
      cues.push(...due.map((cue) => ({ ...cue, at })));
    },
  });

  function draw(): void {
    timeline.advance(now);
    const drawn = new Map(slots);
    for (const { piece, slot, pose, visible } of timeline.changedInstances()) {
      if (visible) {
        drawn.set(`${piece}:${slot}`, pose);
      } else {
        drawn.delete(`${piece}:${slot}`);
      }
    }
    slots = drawn;
    const keyed = new Map<PieceKey, Pose>();
    for (const key of WATCHED) {
      const frame = timeline.frameFor(key);
      if (frame?.visible === true) {
        keyed.set(key, frame.pose);
      }
    }
    frames.push({ at: now, keyed, slots });
  }

  timeline.receive(table.snapshot(), now);
  draw();
  return {
    table,
    timeline,
    cues,
    calls,
    frames,
    now: () => now,
    receive: (message: TableMessage) => timeline.receive(message, now),
    setInstant: (reason: "hidden" | "reducedMotion" | "noScene", on: boolean) =>
      timeline.setInstant(reason, on, now),
    run(ms: number) {
      for (const end = now + ms; now < end;) {
        now += FRAME_MS;
        draw();
      }
    },
    runUntil(seq: number) {
      while (timeline.displayedSeq() < seq) {
        now += FRAME_MS;
        draw();
      }
    },
  };
}

type HeardTable = ReturnType<typeof heardTable>;

function timesOf(
  cues: ReadonlyArray<HeardCue>,
  ...sounds: ReadonlyArray<SoundName>
): ReadonlyArray<number> {
  return cues.flatMap(({ sound, at }) => (sounds.includes(sound) ? [at] : []));
}

function motionOf({ frames }: HeardTable, key: PieceKey): Motion {
  return frames.map(({ at, keyed }) => ({ at, pose: keyed.get(key) }));
}

function slotMotion(
  { frames }: HeardTable,
  slot: string,
  from: number,
): Motion {
  return frames
    .filter(({ at }) => at >= from)
    .map(({ at, slots }) => ({ at, pose: slots.get(slot) }));
}

/** The first frame that draws the piece. */
function appearsAt(motion: Motion): number | undefined {
  return motion.find(({ pose }) => pose !== undefined)?.at;
}

/** The last frame that has the card lying flat on its face, before it starts to turn over. */
function turnsFrom(motion: Motion): number | undefined {
  return motion.findLast(({ pose }) => pose?.roll === FACE_DOWN_ROLL)?.at;
}

/** The frame that brings the piece to where it first stops, from `from` on. */
function stopsAt(motion: Motion, from = 0): number | undefined {
  return motion.find(
    ({ at, pose }, index) =>
      at >= from &&
      pose !== undefined &&
      JSON.stringify(motion[index + 1]?.pose) === JSON.stringify(pose),
  )?.at;
}

/** The first chip slot drawn after `from` that wasn't in the frame before. */
function firstNewChip({ frames }: HeardTable, from: number) {
  for (const [index, { at, slots }] of frames.entries()) {
    const before = frames[index - 1]?.slots;
    const slot = [...slots.keys()].find(
      (id) => id.startsWith("chip") && before?.has(id) === false,
    );
    if (at > from && slot !== undefined) {
      return { at, slot };
    }
  }
  throw new Error("No chip came onto the table");
}

/** The first frame after `from` with a chip fewer in one of the slots. */
function firstEmptiedChip({ frames }: HeardTable, from: number) {
  return frames.find(({ at, slots }, index) =>
    [...(frames[index - 1]?.slots.keys() ?? [])].some(
      (id) => at > from && id.startsWith("chip") && !slots.has(id),
    ),
  )?.at;
}

const RACK_POSES = CHIP_DENOMINATIONS.flatMap((denomination) =>
  Array.from({ length: RACK_PLACES }, (_, place) =>
    trayPose(denomination, place),
  ),
);

function isInRack({ x, y, z }: Pose): boolean {
  return RACK_POSES.some(
    (place) => Math.hypot(place.x - x, place.y - y, place.z - z) < RACK_REACH,
  );
}

/** When each chip that ends in the rack after `from` goes, once per chip. */
function rackLandings(
  { frames }: HeardTable,
  from: number,
): ReadonlyArray<number> {
  return frames.flatMap(({ at, slots }, index) =>
    [...(frames[index - 1]?.slots ?? [])].flatMap(([id, pose]) =>
      at > from && id.startsWith("chip") && !slots.has(id) && isInRack(pose)
        ? [at]
        : [],
    ),
  );
}

/** A bet, the lowest unless `stakes` says, and the deal it brings, all landed. */
function dealt(shoe: Hand = WIN_SHOE, stakes?: Stakes) {
  const heard = heardTable([SEAT], shoe, stakes?.balanceCents);
  heard.receive(
    stakes === undefined
      ? heard.table.bet()
      : heard.table.act({ type: "bet", amountCents: stakes.amountCents }),
  );
  heard.run(LANDED_MS);
  return heard;
}

/** A deal landed, then the seat's stand played out until its results show. */
function stood(shoe: Hand, stakes?: Stakes) {
  const heard = dealt(shoe, stakes);
  const stoodAt = heard.now();
  const stand = heard.table.act({ type: "stand" });
  heard.receive(stand);
  heard.runUntil(stand.view.seq);
  return {
    ...heard,
    stoodAt,
    cuesAfter: heard.cues.filter(({ at }) => at > stoodAt),
  };
}

function seqOf(message: TableMessage, type: "dealerPeeked"): number {
  const event =
    message.kind === "update"
      ? message.events.find((candidate) => candidate.type === type)
      : undefined;
  if (event === undefined) {
    throw new Error(`The message had no ${type}`);
  }
  return event.seq;
}

/** A deal played up to the end of the dealer's peek. */
function peeked(shoe: Hand) {
  const heard = heardTable([SEAT], shoe);
  const deal = heard.table.bet();
  const seq = seqOf(deal, "dealerPeeked");
  heard.receive(deal);
  heard.runUntil(seq - 1);
  const peekedFrom = heard.now();
  heard.runUntil(seq);
  return { ...heard, peekedFrom };
}

/** A deal stopped in the middle, with no cue heard yet from then on. */
function midDeal() {
  const heard = heardTable([SEAT], WIN_SHOE);
  heard.receive(heard.table.bet());
  heard.run(MID_DEAL_MS);
  heard.cues.length = 0;
  return heard;
}

describe("a dealt card's sounds", () => {
  it("draw it as it comes out of the shoe", () => {
    const heard = dealt();

    expect(timesOf(heard.cues, "card-draw")).toEqual(
      DEALT.map((key) => appearsAt(motionOf(heard, key))),
    );
  });

  it("turn it as it starts to turn over, up to the card before the hole card", () => {
    const heard = dealt();

    expect(timesOf(heard.cues, "card-turn")).toEqual(
      HEARD_TURNING.map((key) => turnsFrom(motionOf(heard, key))),
    );
  });

  it("are over by the time it stops at its slot", () => {
    const heard = dealt();
    const stops = DEALT.map((key) => stopsAt(motionOf(heard, key)) ?? 0);

    expect(
      heard.cues.filter(
        ({ at, seat }) =>
          seat === null &&
          stops.some((stop) => Math.abs(at - stop) <= NEAR_STOP_MS),
      ),
    ).toEqual([]);
  });
});

describe.each<{
  table: string;
  seats: ReadonlyArray<SeatNumber>;
  shoe: Hand;
}>([
  { table: "one seat", seats: [SEAT], shoe: WIN_SHOE },
  { table: "every seat", seats: SEAT_NUMBERS, shoe: SEVEN_SEAT_SHOE },
])("the hole card's deal with $table", ({ seats, shoe }) => {
  function fullDeal() {
    const heard = heardTable(seats, shoe);
    for (const seat of seats) {
      heard.receive(heard.table.bet(seat));
    }
    heard.run(LANDED_MS);
    return heard;
  }

  it("has no card turning from the shoe to its slot", () => {
    const heard = fullDeal();
    const motion = motionOf(heard, HOLE_CARD);
    const leavesAt = appearsAt(motion) ?? Number.NaN;
    const landsAt = stopsAt(motion) ?? Number.NaN;

    expect([
      landsAt > leavesAt,
      timesOf(heard.cues, "card-turn").filter(
        (at) => at >= leavesAt && at <= landsAt,
      ),
    ]).toEqual([true, []]);
  });

  it("leaves every other face-up card's turn but the last", () => {
    const { cues } = fullDeal();
    const faceUpCards = 2 * seats.length + 1;

    expect(timesOf(cues, "card-turn")).toHaveLength(faceUpCards - 1);
  });
});

describe("the hole card's flip", () => {
  it("snaps as the card lands on the upcard", () => {
    const heard = stood(LOSE_SHOE);
    const [flip = 0] = timesOf(heard.cues, "hole-card-flip");

    expect(flip + HOLE_CARD_SNAP_MS).toBe(
      stopsAt(motionOf(heard, HOLE_CARD), flip),
    );
  });
});

describe("the chips' sounds", () => {
  it("land a bet as its chips stop", () => {
    const heard = dealt();

    expect(timesOf(heard.cues, "chip-land")[0]).toBe(
      stopsAt(motionOf(heard, BET_CHIP)),
    );
  });

  it("drop a lost bet into the rack as its chip goes", () => {
    const heard = stood(LOSE_SHOE);

    expect(timesOf(heard.cuesAfter, "chips-to-rack")[0]).toBe(
      firstEmptiedChip(heard, heard.stoodAt),
    );
  });

  it("take a payout out of the rack as it shows", () => {
    const heard = stood(WIN_SHOE);

    expect(timesOf(heard.cuesAfter, "chips-from-rack")[0]).toBe(
      firstNewChip(heard, heard.stoodAt).at,
    );
  });

  it("land a payout beside the bet, then in the purse", () => {
    const heard = stood(WIN_SHOE);
    const { at, slot } = firstNewChip(heard, heard.stoodAt);
    const payout = slotMotion(heard, slot, at);

    expect([...new Set(timesOf(heard.cuesAfter, "chip-land"))]).toEqual([
      stopsAt(payout),
      payout.find(({ pose }) => pose === undefined)?.at,
    ]);
  });

  it("land a credit's chips from the rack as they stop", () => {
    const heard = heardTable([SEAT], WIN_SHOE);
    heard.receive(heard.table.credit(CREDIT_CENTS));
    heard.run(LANDED_MS);
    const { at, slot } = firstNewChip(heard, 0);

    expect([
      timesOf(heard.cues, "chips-from-rack")[0],
      timesOf(heard.cues, "chip-land")[0],
    ]).toEqual([at, stopsAt(slotMotion(heard, slot, at))]);
  });

  it("land a withdrawn bet in the purse as its chip gets there", () => {
    const heard = heardTable([SEAT, OTHER_SEAT], WIN_SHOE);
    heard.receive(heard.table.bet());
    heard.run(LANDED_MS);
    const withdrawnAt = heard.now();
    heard.receive(heard.table.act({ type: "withdrawBet" }));
    heard.run(LANDED_MS);

    expect(
      timesOf(heard.cues, "chip-land").filter((at) => at > withdrawnAt),
    ).toEqual([firstEmptiedChip(heard, withdrawnAt)]);
  });

  it("drop each chip sent back for change into the rack as it gets there", () => {
    const heard = stood(WIN_SHOE, PAID_IN_CHANGE);
    const landings = rackLandings(heard, heard.stoodAt);

    expect([
      landings.length > 0,
      timesOf(heard.cuesAfter, "chips-to-rack"),
    ]).toEqual([true, landings]);
  });

  it("say whose chips they are", () => {
    const { cues } = stood(WIN_SHOE);

    expect(
      new Set(
        cues
          .filter(({ sound }) => sound.startsWith("chip"))
          .map(({ seat }) => seat),
      ),
    ).toEqual(new Set([SEAT]));
  });
});

describe("clearing a round", () => {
  it("makes one sound, as the first card leaves", () => {
    const heard = stood(LOSE_SHOE);
    const endedAt = heard.now();
    heard.run(RESULTS_HOLD_MS + LANDED_MS);
    const before = motionOf(heard, "hand:0:1").filter(
      ({ at, pose }) => at > endedAt && pose !== undefined,
    );

    // Its key goes with the first frame that moves it.
    expect(timesOf(heard.cues, "card-discard")).toEqual([
      (before.at(-1)?.at ?? 0) + FRAME_MS,
    ]);
  });
});

describe("what the sounds give away", () => {
  it("is nothing while the dealer peeks", () => {
    const { cues, peekedFrom } = peeked(DEALER_BLACKJACK_SHOE);

    expect(cues.filter(({ at }) => at >= peekedFrom)).toEqual([]);
  });

  it("is the same up to the peek's end with a dealer blackjack as without", () => {
    expect(peeked(DEALER_BLACKJACK_SHOE).cues).toEqual(
      peeked(PEEK_CLEARS_SHOE).cues,
    );
  });

  it("is no result before a dealer blackjack's hole card has landed", () => {
    const heard = peeked(DEALER_BLACKJACK_SHOE);
    heard.run(LANDED_MS);
    const [flip = 0] = timesOf(heard.cues, "hole-card-flip");
    const landedAt = stopsAt(motionOf(heard, HOLE_CARD), flip) ?? 0;
    const chips = timesOf(
      heard.cues,
      "chip-land",
      "chips-to-rack",
      "chips-from-rack",
    ).filter((at) => at > heard.peekedFrom);

    expect([flip > 0, chips.length > 0, Math.min(...chips) > landedAt]).toEqual(
      [true, true, true],
    );
  });
});

describe("skipped motion", () => {
  it("is silent on a snapshot", () => {
    const heard = midDeal();

    heard.receive(heard.table.snapshot());
    heard.run(LANDED_MS);

    expect(heard.cues).toEqual([]);
  });

  it("is silent when the tab hides mid-deal, and once it's back", () => {
    const heard = midDeal();

    heard.setInstant("hidden", true);
    heard.setInstant("hidden", false);
    heard.run(LANDED_MS);

    expect(heard.cues).toEqual([]);
  });

  it("is silent for an update in a hidden tab", () => {
    const heard = heardTable([SEAT], WIN_SHOE);
    heard.setInstant("hidden", true);

    heard.receive(heard.table.bet());
    heard.setInstant("hidden", false);
    heard.run(LANDED_MS);

    expect(heard.cues).toEqual([]);
  });

  it("is silent for an update in a hidden tab with reduced motion", () => {
    const heard = heardTable([SEAT], WIN_SHOE);
    heard.setInstant("reducedMotion", true);
    heard.setInstant("hidden", true);

    heard.receive(heard.table.bet());

    expect(heard.cues).toEqual([]);
  });

  it("is silent with no scene", () => {
    const heard = heardTable([SEAT], WIN_SHOE);
    heard.setInstant("noScene", true);

    heard.receive(heard.table.bet());
    heard.run(LANDED_MS);

    expect(heard.cues).toEqual([]);
  });

  it("drops a flushed backlog's sounds and keeps the newest update's", () => {
    const heard = heardTable(SEAT_NUMBERS, SEVEN_SEAT_SHOE);
    for (const seat of SEAT_NUMBERS) {
      heard.receive(heard.table.bet(seat));
    }
    heard.run(MID_DEAL_MS);
    heard.cues.length = 0;

    heard.receive(heard.table.act({ type: "hit" }, 1));
    heard.run(LANDED_MS);

    expect(heard.cues.map(({ sound }) => sound)).toEqual([
      "card-draw",
      "card-turn",
    ]);
  });

  it("drops the sounds waiting when reduced motion is turned on", () => {
    const heard = midDeal();

    heard.setInstant("reducedMotion", true);
    heard.run(LANDED_MS);

    expect(heard.cues).toEqual([]);
  });

  it("plays a reduced-motion deal's draw and its chips in one go, and nothing after", () => {
    const heard = heardTable([SEAT], WIN_SHOE);
    heard.setInstant("reducedMotion", true);

    heard.receive(heard.table.bet());
    heard.run(LANDED_MS);

    expect(heard.calls.map((sounds) => new Set(sounds))).toEqual([
      new Set(["chip-land", "card-draw"]),
    ]);
  });
});

/** Plays a scenario as the replay page does, from its first seat, and counts what's heard. */
function replaySounds(id: string, yourSeat: SeatNumber) {
  const scenario = SCENARIOS.find((each) => each.id === id);
  if (scenario === undefined) {
    throw new Error(`No scenario ${id}`);
  }
  const { snapshot, steps } = buildReplay(scenario, "default");
  const counts: Partial<Record<SoundName, number>> = {};
  const timeline = createTimeline({
    onWake: () => undefined,
    onCues: createTableSounds(
      {
        play: (sound) => {
          counts[sound] = (counts[sound] ?? 0) + 1;
        },
      },
      (seat) => seat === yourSeat,
    ),
  });
  let now = 0;
  const run = (ms: number) => {
    for (const end = now + ms; now < end;) {
      now += FRAME_MS;
      timeline.advance(now);
    }
  };
  timeline.receive({ kind: "snapshot", view: snapshot }, now);
  for (const { view, events } of steps) {
    run(REPLAY_STEP_MS);
    timeline.receive({ kind: "update", view, events }, now);
  }
  run(RESULTS_HOLD_MS + LANDED_MS);
  return counts;
}

describe("a whole round", () => {
  it("makes each move's sound", () => {
    expect(replaySounds("blackjack-against-ten-peek-clears", 1)).toEqual({
      // Two hands and the dealer's three cards, all but the hole card and the one dealt before it heard turning.
      "card-draw": 7,
      "card-turn": 5,
      "hole-card-flip": 1,
      "card-discard": 1,
      // Two bets, then seat 1's blackjack paid beside its bet and both home together.
      "chip-land": 4,
      "chips-from-rack": 1,
      // Seat 2's lost bet.
      "chips-to-rack": 1,
    });
  });
});
