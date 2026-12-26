import { describe, expect, it } from "vitest";

import type { Bets } from "@aceface/engine/roulette";

import { betList, betListAtom } from "@/scene/roulette/hud/betList";
import {
  BALL_LANDS_MS,
  WATCH_LANDED_MS,
} from "@/scene/roulette/timeline/timing";
import { placeChipAtom, spinAtom, undoBetAtom } from "@/state/rouletteBets";
import {
  BET_CENTS,
  rouletteTable,
  sharedRoulette,
  watchedRoulette,
} from "@/state/testing/rouletteTable";
import { fakeClock } from "@/state/testing/sharedTable";

const STEP_MS = 100;
/** 17 wins the first and black. */
const BETS: Bets = { "17": 1000, red: 5000, "17-20": 1000, black: 2000 };

fakeClock();

const namesOf = ({ rows }: ReturnType<typeof betList>) =>
  rows.map(({ name }) => name);

describe("a list of bets", () => {
  it("has the largest first, and ties in the layout's order", () => {
    const bets: Bets = { red: 1000, "17-20": 1000, "5": 1000, black: 2000 };

    expect(namesOf(betList(bets, null))).toEqual([
      "Black",
      "Number 5",
      "17 and 20",
      "Red",
    ]);
  });

  it("adds up what's down", () => {
    expect(betList(BETS, null).totalCents).toBe(9000);
  });

  it("has what each bet is and pays", () => {
    expect(betList({ "17-20": 1000 }, null).rows).toEqual([
      {
        spotId: "17-20",
        name: "17 and 20",
        payout: "17 to 1",
        cents: 1000,
        netCents: null,
      },
    ]);
  });

  it.each(["5", "0", "00"])("calls a bet on %s alone a number", (spotId) => {
    expect(namesOf(betList({ [spotId]: 1000 }, null))).toEqual([
      `Number ${spotId}`,
    ]);
  });

  it("has the winning ones first once the ball has landed", () => {
    expect(namesOf(betList(BETS, "17"))).toEqual([
      "Black",
      "Number 17",
      "17 and 20",
      "Red",
    ]);
  });

  it("has what each bet came to once the ball has landed", () => {
    const { rows } = betList(BETS, "17");

    expect(rows.map(({ netCents }) => netCents)).toEqual([
      2000, 35_000, 17_000, -5000,
    ]);
  });
});

describe("at a table", () => {
  it("follows each tap before the table answers", () => {
    const { store } = sharedRoulette();
    const totals = ["17", "17", "red"].map((spotId) => {
      store.set(placeChipAtom, spotId);
      return store.get(betListAtom).totalCents;
    });

    expect(totals).toEqual([BET_CENTS, 2 * BET_CENTS, 3 * BET_CENTS]);
  });

  it("follows Undo", () => {
    const { store } = sharedRoulette();
    store.set(placeChipAtom, "17");
    store.set(placeChipAtom, "red");

    store.set(undoBetAtom);

    expect(namesOf(store.get(betListAtom))).toEqual(["Number 17"]);
  });

  it("never has anyone else's bets while they bet", async () => {
    const { store, otherBets } = sharedRoulette();
    store.set(placeChipAtom, "17");

    await otherBets();

    expect(namesOf(store.get(betListAtom))).toEqual(["Number 17"]);
  });

  it("has nothing after a spin only someone else bet on", async () => {
    const { store, otherBets, lock, wait } = sharedRoulette();
    await otherBets();
    await lock();

    await wait(BALL_LANDS_MS);

    expect(store.get(betListAtom).rows).toEqual([]);
  });

  it("has nothing of the last spin at a seat someone else had for it", async () => {
    const { store, table, hear, wait } = watchedRoulette([1]);
    await hear(table.act(1, { type: "setBets", bets: { red: BET_CENTS } }));
    for (const message of table.spin("17")) {
      await hear(message);
    }
    await wait(BALL_LANDS_MS);
    await hear(table.act(1, { type: "leave" }));

    await hear(table.seatYou(1));

    expect(store.get(betListAtom).rows).toEqual([]);
  });

  it("goes as someone else opens the next window", async () => {
    const { store, answerAtOnce, shown, otherBets, lock, wait } =
      sharedRoulette();
    answerAtOnce();
    store.set(placeChipAtom, "17");
    await shown();
    await lock();
    await wait(BALL_LANDS_MS);
    await wait(WATCH_LANDED_MS);

    await otherBets();

    expect(store.get(betListAtom).rows).toEqual([]);
  });
});

async function spunOn17() {
  const table = await rouletteTable("17");
  for (const spotId of ["red", "red", "17", "black"]) {
    table.store.set(placeChipAtom, spotId);
  }
  table.store.set(spinAtom);
  await table.wait(0);
  await table.wait(0);
  return table;
}

describe("a spin on a local table", () => {
  it("changes nothing before the ball lands", async () => {
    const table = await spunOn17();
    const seen = [table.store.get(betListAtom)];
    for (let ms = 0; ms < BALL_LANDS_MS - STEP_MS; ms += STEP_MS) {
      await table.wait(STEP_MS);
      seen.push(table.store.get(betListAtom));
    }

    expect(new Set(seen.map((each) => JSON.stringify(each)))).toEqual(
      new Set([
        JSON.stringify(
          betList(
            { red: 2 * BET_CENTS, "17": BET_CENTS, black: BET_CENTS },
            null,
          ),
        ),
      ]),
    );
  });

  it("marks the winners as the ball lands, with the camera still on the wheel", async () => {
    const table = await spunOn17();

    await table.wait(BALL_LANDS_MS);

    expect(
      table.store
        .get(betListAtom)
        .rows.map(({ name, netCents }) => [name, netCents]),
    ).toEqual([
      ["Number 17", 35 * BET_CENTS],
      ["Black", BET_CENTS],
      ["Red", -2 * BET_CENTS],
    ]);
  });

  it("starts again as you place a chip", async () => {
    const table = await spunOn17();
    await table.wait(BALL_LANDS_MS);
    await table.wait(WATCH_LANDED_MS);

    table.store.set(placeChipAtom, "5");

    expect(namesOf(table.store.get(betListAtom))).toEqual(["Number 5"]);
  });
});
