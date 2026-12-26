import { describe, expect, it } from "vitest";

import { createTableRules, SEAT_NUMBERS } from "@aceface/engine/roulette";
import type { Bets, PublicView, SeatNumber } from "@aceface/engine/roulette";

import { spotPoint } from "@/lib/rouletteSpots";
import {
  layoutChips,
  layoutChipsAtom,
  shortAmount,
} from "@/scene/roulette/pieces/layoutChips";
import {
  BALL_LANDS_MS,
  WATCH_LANDED_MS,
} from "@/scene/roulette/timeline/timing";
import { placeChipAtom, spinAtom } from "@/state/rouletteBets";
import { rouletteTable } from "@/state/testing/rouletteTable";
import { fakeClock } from "@/state/testing/sharedTable";

const YOU: SeatNumber = 4;
const OTHER: SeatNumber = 2;
const STAKE_CENTS = 1000;
const STEP_MS = 100;
const NOTHING_DOWN: Bets = {};
/** 17 wins the first and the last. */
const YOUR_BETS: Bets = {
  "17": STAKE_CENTS,
  "20": STAKE_CENTS,
  black: 2 * STAKE_CENTS,
};

fakeClock();

function viewWith(
  bets: Partial<Record<SeatNumber, Bets>>,
  changes: Partial<PublicView> = {},
): PublicView {
  return {
    seq: 1,
    rules: createTableRules(),
    phase: "betting",
    seats: Object.fromEntries(
      Object.entries(bets).map(([seat, down]) => [
        seat,
        { balanceCents: 0, bets: down, isReady: false },
      ]),
    ),
    round: null,
    lastRound: null,
    pastPockets: [],
    deadline: null,
    ...changes,
  };
}

/** The ball has landed on 17, and nobody has bet since. */
const LANDED = viewWith(
  { [YOU]: NOTHING_DOWN, [OTHER]: NOTHING_DOWN },
  {
    phase: "waiting",
    lastRound: {
      pocket: "17",
      seats: [
        {
          seat: OTHER,
          bets: { "17": STAKE_CENTS, red: STAKE_CENTS },
          netCents: 0,
        },
        { seat: YOU, bets: YOUR_BETS, netCents: 0 },
      ],
    },
  },
);

const spotsOf = ({ chips }: ReturnType<typeof layoutChips>) =>
  chips.map(({ seat, spotId }) => `${seat} on ${spotId}`).toSorted();

describe("while bets are open", () => {
  it("has a chip for each player on each spot", () => {
    const view = viewWith({
      [YOU]: NOTHING_DOWN,
      [OTHER]: { "17": STAKE_CENTS, red: STAKE_CENTS },
    });

    expect(spotsOf(layoutChips(view, YOU, YOUR_BETS, false))).toEqual([
      "2 on 17",
      "2 on red",
      "4 on 17",
      "4 on 20",
      "4 on black",
    ]);
  });

  it("labels only your chips, with what's down", () => {
    const view = viewWith({ [YOU]: NOTHING_DOWN, [OTHER]: { red: 500 } });
    const { amounts } = layoutChips(view, YOU, YOUR_BETS, false);

    expect(amounts.map(({ spotId, text }) => [spotId, text])).toEqual([
      ["17", "10"],
      ["20", "10"],
      ["black", "20"],
    ]);
  });
});

describe("eight players on one spot", () => {
  const everyone = Object.fromEntries(
    SEAT_NUMBERS.map((seat) => [seat, { "17": STAKE_CENTS }]),
  );
  const { chips } = layoutChips(
    viewWith(everyone),
    YOU,
    { "17": STAKE_CENTS },
    false,
  );
  const yours = chips.find(({ seat }) => seat === YOU);

  it("stand in eight places", () => {
    expect(new Set(chips.map(({ x, z }) => `${x} ${z}`)).size).toBe(8);
  });

  it("have yours in the middle", () => {
    expect(yours).toMatchObject(spotPoint("17"));
  });

  it("have yours on top", () => {
    expect(yours?.y).toBe(Math.max(...chips.map(({ y }) => y)));
  });

  it("have one chip on the felt", () => {
    expect(chips.filter(({ isLowest }) => isLowest)).toHaveLength(1);
  });
});

describe("after the ball lands", () => {
  it("keeps every bet while the camera is still on the wheel", () => {
    expect(spotsOf(layoutChips(LANDED, YOU, NOTHING_DOWN, true))).toEqual([
      "2 on 17",
      "2 on red",
      "4 on 17",
      "4 on 20",
      "4 on black",
    ]);
  });

  it("clears the losing ones once the camera leaves it", () => {
    expect(spotsOf(layoutChips(LANDED, YOU, NOTHING_DOWN, false))).toEqual([
      "2 on 17",
      "4 on 17",
      "4 on black",
    ]);
  });

  it("says what your winning ones won", () => {
    const { amounts } = layoutChips(LANDED, YOU, NOTHING_DOWN, false);

    expect(amounts.map(({ text, isWin }) => [text, isWin])).toEqual([
      ["+350", true],
      ["+20", true],
    ]);
  });

  it("clears the winning ones as you place a chip", () => {
    const chips = layoutChips(LANDED, YOU, { "5": STAKE_CENTS }, false);

    expect(spotsOf(chips)).toEqual(["4 on 5"]);
  });

  it("clears the winning ones as someone opens the next window", () => {
    const view: PublicView = {
      ...LANDED,
      phase: "betting",
      seats: viewWith({ [YOU]: NOTHING_DOWN, [OTHER]: { "5": STAKE_CENTS } })
        .seats,
    };

    expect(spotsOf(layoutChips(view, YOU, NOTHING_DOWN, false))).toEqual([
      "2 on 5",
    ]);
  });
});

async function spunOn17() {
  const table = await rouletteTable("17");
  for (const spotId of Object.keys(YOUR_BETS)) {
    table.store.set(placeChipAtom, spotId);
  }
  table.store.set(spinAtom);
  await table.wait(0);
  await table.wait(0);
  return table;
}

describe("a spin on a local table", () => {
  it("changes nothing on the felt before the ball lands", async () => {
    const table = await spunOn17();
    const seen = [table.store.get(layoutChipsAtom)];
    for (let ms = 0; ms < BALL_LANDS_MS - STEP_MS; ms += STEP_MS) {
      await table.wait(STEP_MS);
      seen.push(table.store.get(layoutChipsAtom));
    }

    expect(new Set(seen.map((each) => JSON.stringify(each))).size).toBe(1);
  });

  it("clears the losing chips as the camera leaves the wheel", async () => {
    const table = await spunOn17();
    await table.wait(BALL_LANDS_MS);
    await table.wait(WATCH_LANDED_MS);

    expect(spotsOf(table.store.get(layoutChipsAtom))).toEqual([
      "1 on 17",
      "1 on black",
    ]);
  });
});

it.each([
  [100, "1"],
  [99_900, "999"],
  [100_000, "1K"],
  [129_900, "1.2K"],
  [1_000_000, "10K"],
])("shortens %i cents to %s", (cents, text) => {
  expect(shortAmount(cents)).toBe(text);
});
