import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { soundPlayer } from "@/audio/soundPlayer";
import type { SoundName } from "@/audio/sounds";
import { OTHER_SEATS_GAIN } from "@/scene/common/timeline/soundCues";
import { BALL_LANDS_MS } from "@/scene/roulette/timeline/timing";
import {
  clearBetsAtom,
  layoutBetsAtom,
  pickedChipAtom,
  placeChipAtom,
  repeatBetsAtom,
  takeChipBackAtom,
  undoBetAtom,
} from "@/state/rouletteBets";
import {
  rouletteTable,
  sharedRoulette,
  watchedRoulette,
} from "@/state/testing/rouletteTable";
import { fakeClock } from "@/state/testing/sharedTable";

const OTHER = 2;
const THIRD = 3;
const LATER_MS = 1000;
const CLOSE_MS = 50;
const TO_LAND_MS = 1;
const RED = { type: "setBets", bets: { red: 1000 } } as const;
const BLACK = { type: "setBets", bets: { black: 1000 } } as const;

fakeClock();

type Heard = readonly [sound: SoundName, gain: number];

const YOUR_CHIP: Heard = ["chip-land", 1];
const OTHERS_CHIP: Heard = ["chip-land", OTHER_SEATS_GAIN];

const played: Array<Heard> = [];
beforeEach(() => {
  played.length = 0;
  vi.spyOn(soundPlayer, "play").mockImplementation(
    (name, { gain = 1 } = {}) => {
      played.push([name, gain]);
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** The sounds since this was last asked. */
function heard(): ReadonlyArray<Heard> {
  return played.splice(0);
}

describe("your result", () => {
  it.each([
    ["a win", { red: 1000 }, "result-win"],
    ["a loss", { black: 1000 }, "result-lose"],
    [
      "a win and a loss that come to nothing",
      { red: 1000, black: 1000 },
      "result-push",
    ],
  ] as const)("sounds once the ball lands on %s", async (_, bets, sound) => {
    const table = await rouletteTable("32");
    for (const spotId of Object.keys(bets)) {
      table.store.set(placeChipAtom, spotId);
    }
    await table.wait(0);
    await table.startSpin();
    await table.wait(BALL_LANDS_MS - TO_LAND_MS);
    heard();

    await table.wait(TO_LAND_MS);

    expect(heard()).toEqual([[sound, 1]]);
  });

  it("is silent before the ball lands", async () => {
    const table = await rouletteTable("32");
    await table.betOnRed();

    await table.startSpin();
    await table.wait(BALL_LANDS_MS - TO_LAND_MS);

    expect(heard()).toEqual([]);
  });

  it("is silent with no bet of yours in the spin", async () => {
    const table = sharedRoulette();
    await table.otherBets();
    heard();

    await table.lock();
    await table.wait(BALL_LANDS_MS);

    expect(heard()).toEqual([]);
  });

  it("is silent on a page that joins after the spin", async () => {
    const { table, hear } = watchedRoulette([OTHER]);
    table.act(OTHER, RED);
    table.spin("32");

    await hear(table.snapshot());

    expect(heard()).toEqual([]);
  });

  it("isn't the last player's, once you've taken their seat", async () => {
    const { table, hear, wait } = watchedRoulette([OTHER]);
    await hear(table.act(OTHER, RED));
    for (const message of table.spin("32")) {
      await hear(message);
    }
    await wait(LATER_MS);
    await hear(table.act(OTHER, { type: "leave" }));
    await hear(table.seatYou(OTHER));
    heard();

    await wait(BALL_LANDS_MS);

    expect(heard()).toEqual([]);
  });

  it("sounds once for two spins that land together", async () => {
    const table = await rouletteTable("32");
    await table.playRound("32");
    await table.betOnRed();
    await table.startSpin("32");
    await table.betOnRed();
    await table.startSpin("17");
    heard();

    table.timeline.setInstant("reducedMotion", true, performance.now());

    expect(heard()).toEqual([["result-lose", 1]]);
  });
});

describe("your chips", () => {
  it("sound once for a chip, taking it back, Undo and Clear", async () => {
    const { store, wait } = await rouletteTable();

    const sounds: Array<ReadonlyArray<Heard>> = [];
    for (const change of [
      () => store.set(placeChipAtom, "17"),
      () => store.set(takeChipBackAtom, "17"),
      () => store.set(undoBetAtom),
      () => store.set(clearBetsAtom),
    ]) {
      change();
      await wait(LATER_MS);
      sounds.push(heard());
    }
    await wait(LATER_MS);

    expect([...sounds, heard()]).toEqual([
      [YOUR_CHIP],
      [YOUR_CHIP],
      [YOUR_CHIP],
      [YOUR_CHIP],
      [],
    ]);
  });

  it("sound once for a Repeat of several", async () => {
    const table = await rouletteTable("0");
    table.store.set(placeChipAtom, "17");
    table.store.set(placeChipAtom, "red");
    await table.wait(0);
    await table.startSpin();
    await table.wait(BALL_LANDS_MS);
    heard();

    table.store.set(repeatBetsAtom);

    expect(heard()).toEqual([YOUR_CHIP]);
  });

  it("are silent when one can't go down", async () => {
    const { store } = await rouletteTable("32", { maxBetCents: 1000 });
    store.set(pickedChipAtom, 10);
    store.set(placeChipAtom, "17");
    heard();

    store.set(placeChipAtom, "17");

    expect([heard(), store.get(layoutBetsAtom)]).toEqual([[], { "17": 1000 }]);
  });

  it("are silent as the table takes them", async () => {
    const table = sharedRoulette();
    table.store.set(placeChipAtom, "17");
    await table.shown();
    heard();

    await table.answer();

    expect(heard()).toEqual([]);
  });

  it("are silent when bets lock before the table has them", async () => {
    const table = sharedRoulette();
    table.store.set(placeChipAtom, "17");
    await table.shown();
    await table.answer();
    table.store.set(placeChipAtom, "20");
    heard();

    await table.lock();

    expect(heard()).toEqual([]);
  });
});

describe("another player's chips", () => {
  it("sound quieter than yours", async () => {
    const table = sharedRoulette();

    await table.otherBets();

    expect(heard()).toEqual([OTHERS_CHIP]);
  });

  it("make one sound when two players' come close together", async () => {
    const { table, hear } = watchedRoulette([OTHER, THIRD]);

    await hear(table.act(OTHER, RED));
    await hear(table.act(THIRD, RED));

    expect(heard()).toEqual([OTHERS_CHIP]);
  });

  it("sound again a while later", async () => {
    const { table, hear, wait } = watchedRoulette([OTHER]);
    await hear(table.act(OTHER, RED));
    await wait(LATER_MS);

    await hear(table.act(OTHER, BLACK));

    expect(heard()).toEqual([OTHERS_CHIP, OTHERS_CHIP]);
  });
});

describe("chips close together", () => {
  it("make one sound when both are yours", async () => {
    const { store, wait } = await rouletteTable();
    store.set(placeChipAtom, "17");
    await wait(CLOSE_MS);

    store.set(placeChipAtom, "20");

    expect(heard()).toEqual([YOUR_CHIP]);
  });

  it("let yours sound over another player's", async () => {
    const table = sharedRoulette();
    await table.otherBets();

    table.store.set(placeChipAtom, "17");

    expect(heard()).toEqual([OTHERS_CHIP, YOUR_CHIP]);
  });

  it("leave another player's out as your result sounds", async () => {
    const table = sharedRoulette();
    table.store.set(placeChipAtom, "red");
    await table.shown();
    await table.answer();
    await table.lock();
    await table.otherBets();
    heard();

    await table.wait(BALL_LANDS_MS);

    expect(heard()).toEqual([["result-lose", 1]]);
  });

  it("leave another player's out after yours", async () => {
    const table = sharedRoulette();
    table.store.set(placeChipAtom, "17");

    await table.otherBets();

    expect(heard()).toEqual([YOUR_CHIP]);
  });
});
