import { describe, expect, it } from "vitest";

import { SPOTS } from "@aceface/engine/roulette";
import type { Bets } from "@aceface/engine/roulette";

import type { ChipDenomination } from "@/lib/chips";
import { BALL_LANDS_MS } from "@/scene/roulette/timeline/timing";
import { LAYOUT_INTERVAL_MS, MESSAGE_BUDGET } from "@/state/rouletteBetSender";
import {
  aimRefusalAtom,
  canClearAtom,
  canLeaveAtom,
  canRepeatAtom,
  canSpinAtom,
  canUndoAtom,
  clearBetsAtom,
  draftBetsAtom,
  isBettingOpenAtom,
  isDraftLateAtom,
  layoutBetsAtom,
  leaveAtom,
  pickedChipAtom,
  placeChipAtom,
  pointerSpotAtom,
  repeatBetsAtom,
  spinAtom,
  takeChipBackAtom,
  undoBetAtom,
} from "@/state/rouletteBets";
import {
  ANSWER_TIMEOUT_MS,
  REJECTION_MS,
  rejectionAtom,
} from "@/state/sending";
import { announcementAtom } from "@/state/table";
import { rouletteTable, sharedRoulette } from "@/state/testing/rouletteTable";
import { fakeClock } from "@/state/testing/sharedTable";
import { undrawnTable } from "@/state/testing/undrawnTable";
import { balanceCentsAtom } from "@/state/wallet";

type Table = Pick<ReturnType<typeof sharedRoulette>, "store">;

const CHIP_CENTS = 1000;
const TAP_MS = 100;
const TAP_AND_SPIN_MS = 900;
const WINDOW_MS = 10_000;

fakeClock();

const setBets = (bets: Bets) => ({ type: "setBets", bets });
const READY = { type: "ready" };
const LEAVE = { type: "leave" };
const SEAT_CENTS = 100_000;

function tap({ store }: Table, ...spotIds: ReadonlyArray<string>): void {
  for (const spotId of spotIds) {
    store.set(placeChipAtom, spotId);
  }
}

/** The most the table heard from you in any stretch as long as its window. */
function mostInWindow({
  sentAt,
}: Pick<ReturnType<typeof sharedRoulette>, "sentAt">): number {
  const times = sentAt();
  return Math.max(
    ...times.map(
      (from) =>
        times.filter((at) => at >= from && at < from + WINDOW_MS).length,
    ),
  );
}

const layout = ({ store }: Table): Bets => store.get(layoutBetsAtom);

const takeBack = ({ store }: Table) => store.set(takeChipBackAtom, "17");

function pick({ store }: Table, credits: ChipDenomination): void {
  store.set(pickedChipAtom, credits);
}

/** Your 17 is down and your 20 waits its turn as bets lock. */
async function lockedOut() {
  const table = sharedRoulette();
  tap(table, "17");
  await table.shown();
  await table.answer();
  tap(table, "20");
  await table.lock();
  return table;
}

/** A spin on 0 has lost what these bets were. */
async function lostRound(credits: ChipDenomination) {
  const table = await rouletteTable("0");
  pick(table, credits);
  tap(table, "17", "red");
  await table.wait(0);
  table.store.set(spinAtom);
  await table.wait(0);
  await table.wait(BALL_LANDS_MS);
  await table.wait(0);
  return table;
}

describe("sending the layout", () => {
  it("sends the first chip at once", async () => {
    const table = sharedRoulette();
    tap(table, "17");
    await table.shown();

    expect(table.sent()).toEqual([setBets({ "17": CHIP_CENTS })]);
  });

  it("shows a chip before the table has answered", async () => {
    const table = sharedRoulette();
    tap(table, "17");
    await table.shown();

    expect(layout(table)).toEqual({ "17": CHIP_CENTS });
  });

  it("sends the quick chips after the first together", async () => {
    const table = sharedRoulette();
    table.answerAtOnce();
    for (const spotId of ["17", "17-20", "17", "red"]) {
      tap(table, spotId);
      await table.wait(TAP_MS);
    }
    await table.wait(LAYOUT_INTERVAL_MS);

    expect(table.sent()).toEqual([
      setBets({ "17": CHIP_CENTS }),
      setBets({ "17": 2 * CHIP_CENTS, "17-20": CHIP_CENTS, red: CHIP_CENTS }),
    ]);
  });

  it("waits for its last layout's answer", async () => {
    const table = sharedRoulette();
    tap(table, "17");
    await table.shown();
    tap(table, "20");
    await table.wait(2 * LAYOUT_INTERVAL_MS);

    expect(table.sent()).toHaveLength(1);
  });

  it("stays under what the table takes from one socket, with a spin in it", async () => {
    const table = sharedRoulette();
    table.answerAtOnce();
    for (let ms = 0; ms < 2 * WINDOW_MS; ms += TAP_MS) {
      tap(table, "17");
      if (ms === WINDOW_MS) {
        table.store.set(spinAtom);
      }
      await table.wait(TAP_MS);
    }

    expect(mostInWindow(table)).toBeLessThanOrEqual(MESSAGE_BUDGET);
  });

  it("stays under it with a Spin after every tap", async () => {
    const table = sharedRoulette();
    await table.otherBets();
    table.answerAtOnce();
    for (let ms = 0; ms < 2 * WINDOW_MS; ms += TAP_AND_SPIN_MS) {
      tap(table, "17");
      await table.shown();
      table.store.set(spinAtom);
      await table.wait(TAP_AND_SPIN_MS);
    }

    expect(mostInWindow(table)).toBeLessThanOrEqual(MESSAGE_BUDGET);
  });

  it("sends every chip before the ready of a Spin that had to wait", async () => {
    const table = sharedRoulette();
    await table.otherBets();
    table.answerAtOnce();
    for (let taps = 0; taps < MESSAGE_BUDGET; taps += 1) {
      tap(table, "17");
      await table.shown();
      table.store.set(spinAtom);
      await table.shown();
    }
    tap(table, "20");
    table.store.set(spinAtom);
    const onFelt = layout(table);
    await table.wait(WINDOW_MS);

    expect(table.sent().slice(-2)).toEqual([setBets(onFelt), READY]);
  });

  it("sends nothing for a chip taken back before it went", async () => {
    const table = sharedRoulette();
    table.answerAtOnce();
    tap(table, "17");
    await table.wait(TAP_MS);
    tap(table, "20");
    table.store.set(undoBetAtom);
    await table.wait(LAYOUT_INTERVAL_MS);

    expect(table.sent()).toEqual([setBets({ "17": CHIP_CENTS })]);
  });

  it("sends the layout again when a chip is taken back on its way", async () => {
    const table = sharedRoulette();
    tap(table, "17");
    await table.shown();
    table.store.set(undoBetAtom);
    await table.answer();
    await table.wait(LAYOUT_INTERVAL_MS);

    expect(table.sent().at(-1)).toEqual(setBets({}));
  });

  it("forgets the draft once the scene shows the same bets", async () => {
    const table = sharedRoulette();
    tap(table, "17");
    await table.shown();
    await table.answer();

    expect(table.store.get(draftBetsAtom)).toBeNull();
  });
});

describe("Spin", () => {
  it("sends a layout that's still waiting its turn, then ready", async () => {
    const table = sharedRoulette();
    table.answerAtOnce();
    tap(table, "17");
    await table.shown();
    tap(table, "20");
    table.store.set(spinAtom);
    await table.shown();

    expect(table.sent().slice(1)).toEqual([
      setBets({ "17": CHIP_CENTS, "20": CHIP_CENTS }),
      READY,
    ]);
  });

  it("isn't sent before the layout has its answer", async () => {
    const table = sharedRoulette();
    tap(table, "17");
    table.store.set(spinAtom);
    await table.wait(LAYOUT_INTERVAL_MS);

    expect(table.sent()).toEqual([setBets({ "17": CHIP_CENTS })]);
  });

  it("takes along a chip placed while an earlier layout waits for its answer", async () => {
    const table = sharedRoulette();
    tap(table, "17");
    await table.shown();
    tap(table, "20");
    table.store.set(spinAtom);
    await table.answer();
    await table.answer();

    expect(table.sent()).toEqual([
      setBets({ "17": CHIP_CENTS }),
      setBets({ "17": CHIP_CENTS, "20": CHIP_CENTS }),
      READY,
    ]);
  });

  it("spins every chip on the felt on a local table", async () => {
    const table = await rouletteTable("17");
    tap(table, "17");
    await table.wait(0);
    tap(table, "20", "red");
    table.store.set(spinAtom);
    await table.wait(0);
    await table.wait(BALL_LANDS_MS);
    await table.wait(0);

    expect(table.timeline.displayed()?.lastRound?.seats[0]?.bets).toEqual({
      "17": CHIP_CENTS,
      "20": CHIP_CENTS,
      red: CHIP_CENTS,
    });
  });

  it.each([
    {
      what: "a chip",
      change: ({ store }: Table) => store.set(placeChipAtom, "20"),
    },
    { what: "Undo", change: ({ store }: Table) => store.set(undoBetAtom) },
    {
      what: "a chip taken back",
      change: ({ store }: Table) => store.set(takeChipBackAtom, "18"),
    },
  ])("is taken back by $what", async ({ change }) => {
    const table = sharedRoulette();
    tap(table, "17");
    await table.shown();
    tap(table, "18");
    table.store.set(spinAtom);
    change(table);
    await table.answer();
    await table.wait(LAYOUT_INTERVAL_MS);

    expect(table.sent()).not.toContainEqual(READY);
  });

  it("is off from the press until the table has heard it", async () => {
    const table = sharedRoulette();
    tap(table, "17");
    table.store.set(spinAtom);
    await table.shown();

    expect(table.store.get(canSpinAtom)).toBe(false);
  });

  it("is off with nothing down", () => {
    const { store } = sharedRoulette();

    expect(store.get(canSpinAtom)).toBe(false);
  });

  it("skips the spin with nothing of yours down once someone else has bet", async () => {
    const table = sharedRoulette();
    await table.otherBets();
    table.store.set(spinAtom);
    await table.shown();

    expect(table.sent()).toEqual([READY]);
  });
});

describe("Leave", () => {
  it("goes at once with nothing on its way", async () => {
    const table = sharedRoulette();

    table.store.set(leaveAtom);
    await table.shown();

    expect(table.sent()).toEqual([LEAVE]);
  });

  it("waits for the answer to your last layout", async () => {
    const table = sharedRoulette();
    tap(table, "17");
    await table.shown();
    table.store.set(leaveAtom);
    await table.shown();
    const before = table.sent();

    await table.answer();

    expect([before, table.sent()]).toEqual([
      [setBets({ 17: CHIP_CENTS })],
      [setBets({ 17: CHIP_CENTS }), LEAVE],
    ]);
  });

  it("still goes after your last layout is refused", async () => {
    const table = sharedRoulette();
    tap(table, "17");
    await table.shown();
    table.store.set(leaveAtom);
    await table.shown();

    await table.refuse("insufficientBalance");

    expect(table.sent()).toEqual([setBets({ 17: CHIP_CENTS }), LEAVE]);
  });

  it("isn't sent again once it's refused itself", async () => {
    const table = sharedRoulette();
    table.store.set(leaveAtom);
    await table.shown();

    await table.refuse("tableBusy");
    await table.wait(LAYOUT_INTERVAL_MS);

    expect(table.sent()).toEqual([LEAVE]);
  });

  it("goes in place of chips the table hasn't been sent", async () => {
    const table = sharedRoulette();
    tap(table, "17");
    await table.shown();
    tap(table, "20");
    table.store.set(leaveAtom);
    await table.answer();
    await table.answer();
    await table.wait(LAYOUT_INTERVAL_MS);

    expect(table.sent()).toEqual([setBets({ 17: CHIP_CENTS }), LEAVE]);
  });

  it("shows your chips back in your balance", async () => {
    const table = sharedRoulette();
    tap(table, "17");
    await table.shown();
    await table.answer();
    table.report({ balanceCents: 0, tableId: "roulette" });
    await table.shown();
    const seated = table.store.get(balanceCentsAtom);

    table.store.set(leaveAtom);
    await table.shown();
    await table.answer();

    expect([seated, table.store.get(balanceCentsAtom)]).toEqual([
      SEAT_CENTS - CHIP_CENTS,
      SEAT_CENTS,
    ]);
  });

  it("is off while the ball rolls", async () => {
    const table = await lockedOut();

    expect(table.store.get(canLeaveAtom)).toBe(false);
  });

  it("isn't sent once bets lock before it goes", async () => {
    const table = sharedRoulette();
    await table.otherBets();
    tap(table, "17");
    await table.shown();
    table.store.set(leaveAtom);

    await table.lock();
    await table.wait(BALL_LANDS_MS);
    await table.wait(LAYOUT_INTERVAL_MS);

    expect(table.sent()).toEqual([setBets({ 17: CHIP_CENTS })]);
  });
});

describe("a layout the table doesn't take", () => {
  it("goes back to the table's when it's refused", async () => {
    const table = sharedRoulette();
    tap(table, "17");
    await table.shown();
    await table.answer();
    tap(table, "20");
    await table.wait(LAYOUT_INTERVAL_MS);
    await table.refuse("insufficientBalance");

    expect(layout(table)).toEqual({ "17": CHIP_CENTS });
  });

  it("isn't sent again after a refusal", async () => {
    const table = sharedRoulette();
    tap(table, "17");
    await table.shown();
    await table.refuse("insufficientBalance");
    await table.wait(LAYOUT_INTERVAL_MS);

    expect(table.sent()).toHaveLength(1);
  });

  it("has nothing left to undo after a refusal", async () => {
    const table = sharedRoulette();
    tap(table, "17");
    await table.shown();
    await table.refuse("insufficientBalance");

    expect(table.store.get(canUndoAtom)).toBe(false);
  });

  it("goes back when there's no answer, and isn't sent again", async () => {
    const table = sharedRoulette();
    tap(table, "17");
    await table.shown();
    await table.wait(ANSWER_TIMEOUT_MS + LAYOUT_INTERVAL_MS);

    expect([layout(table), table.sent().length]).toEqual([{}, 1]);
  });

  it("says when there's no answer", async () => {
    const table = sharedRoulette();
    tap(table, "17");
    await table.shown();
    await table.wait(ANSWER_TIMEOUT_MS);

    expect(table.store.get(rejectionAtom)?.reason).toBe("noAnswer");
  });

  it("takes no chip while the link is down", async () => {
    const table = sharedRoulette();
    table.status("reconnecting");
    tap(table, "17");
    await table.shown();

    expect(layout(table)).toEqual({});
  });

  it("isn't sent again on a new link", async () => {
    const table = sharedRoulette();
    tap(table, "17");
    await table.shown();
    tap(table, "20");
    table.status("reconnecting");
    table.status("online");
    await table.reconnect();
    await table.wait(LAYOUT_INTERVAL_MS);

    expect([layout(table), table.sent().length]).toEqual([{}, 1]);
  });
});

describe("a lock", () => {
  it("leaves only the chips it took", async () => {
    expect(layout(await lockedOut())).toEqual({ "17": CHIP_CENTS });
  });

  it("says a chip that hadn't gone was too late", async () => {
    const { store } = await lockedOut();

    expect(store.get(isDraftLateAtom)).toBe(true);
  });

  it("keeps a late chip out of the next window", async () => {
    const table = await lockedOut();
    await table.wait(BALL_LANDS_MS);
    await table.wait(LAYOUT_INTERVAL_MS);

    expect([layout(table), table.sent().length]).toEqual([{}, 1]);
  });

  it("stops saying it was too late once the ball lands", async () => {
    const table = await lockedOut();
    await table.wait(BALL_LANDS_MS);

    expect(table.store.get(isDraftLateAtom)).toBe(false);
  });

  it("stops saying it was too late after a while when nobody had bet", async () => {
    const table = sharedRoulette();
    table.answerAtOnce();
    tap(table, "17");
    await table.wait(LAYOUT_INTERVAL_MS);
    table.store.set(clearBetsAtom);
    await table.shown();
    tap(table, "20");
    await table.lock();
    const wasLate = table.store.get(isDraftLateAtom);
    await table.wait(REJECTION_MS);

    expect([wasLate, table.store.get(isDraftLateAtom)]).toEqual([true, false]);
  });

  it("leaves a layout that was on its way to its refusal", async () => {
    const table = sharedRoulette();
    await table.otherBets();
    tap(table, "17");
    await table.shown();
    await table.lock();

    expect([table.store.get(isDraftLateAtom), layout(table)]).toEqual([
      false,
      {},
    ]);
  });

  it("takes no chip while the ball rolls", async () => {
    const table = await lockedOut();
    tap(table, "20");

    expect(layout(table)).toEqual({ "17": CHIP_CENTS });
  });

  it("takes no chip once a second spin waits for the wheel to stop", async () => {
    const table = await lockedOut();
    await table.wait(BALL_LANDS_MS);
    await table.otherBets();
    await table.lock();
    tap(table, "17");

    expect([table.store.get(isBettingOpenAtom), layout(table)]).toEqual([
      false,
      {},
    ]);
  });

  it("opens betting again when the ball lands", async () => {
    const table = await lockedOut();
    await table.wait(BALL_LANDS_MS);

    expect(table.store.get(isBettingOpenAtom)).toBe(true);
  });

  it("leaves nothing to undo in the next window", async () => {
    const table = await lockedOut();
    await table.wait(BALL_LANDS_MS);

    expect(table.store.get(canUndoAtom)).toBe(false);
  });
});

describe("a table that isn't drawn in full yet", () => {
  it("takes no chip", () => {
    const table = sharedRoulette();
    undrawnTable(table.store, "K7M2QX-roulette-1");

    tap(table, "17");

    expect(layout(table)).toEqual({});
  });

  it("takes one once it is", () => {
    const table = sharedRoulette();
    const draw = undrawnTable(table.store, "K7M2QX-roulette-1");

    draw();
    tap(table, "17");

    expect(layout(table)).toEqual({ "17": CHIP_CENTS });
  });
});

describe("what a chip can go on", () => {
  const seventeen = SPOTS.find(({ id }) => id === "17") ?? null;

  it("stops at a spot's maximum", async () => {
    const table = await rouletteTable("0", { maxBetCents: 2 * CHIP_CENTS });
    tap(table, "17", "17", "17");

    expect(layout(table)).toEqual({ "17": 2 * CHIP_CENTS });
  });

  it("says a spot is at its maximum", async () => {
    const table = await rouletteTable("0", { maxBetCents: CHIP_CENTS });
    tap(table, "17");
    table.store.set(pointerSpotAtom, seventeen);

    expect(table.store.get(aimRefusalAtom)).toBe("betOutOfRange");
  });

  it("stops at your balance, counting what isn't sent yet", async () => {
    const table = await rouletteTable();
    pick(table, 500);
    tap(table, "17", "18", "19");

    expect(layout(table)).toEqual({ "17": 50_000, "18": 50_000 });
  });

  it("counts what's down once the table has taken it", async () => {
    const table = await rouletteTable();
    pick(table, 500);
    tap(table, "17");
    await table.wait(LAYOUT_INTERVAL_MS);
    tap(table, "18", "19");

    expect(layout(table)).toEqual({ "17": 50_000, "18": 50_000 });
  });

  it("says you haven't the credits for the picked chip", async () => {
    const table = await rouletteTable();
    pick(table, 5000);
    table.store.set(pointerSpotAtom, seventeen);

    expect(table.store.get(aimRefusalAtom)).toBe("insufficientBalance");
  });

  it("keeps the picked chip when it costs too much", async () => {
    const table = await rouletteTable();
    pick(table, 500);
    tap(table, "17", "18");

    expect(table.store.get(pickedChipAtom)).toBe(500);
  });

  it.each([
    { rules: {}, credits: 10 },
    { rules: { minBetCents: 2500 }, credits: 25 },
    { rules: { maxBetCents: 500 }, credits: 5 },
  ])(
    "starts on $credits at a table with $rules",
    async ({ rules, credits }) => {
      const { store } = await rouletteTable("0", rules);

      expect(store.get(pickedChipAtom)).toBe(credits);
    },
  );
});

describe("taking a chip back", () => {
  it("leaves the rest of the bet", async () => {
    const table = await rouletteTable();
    tap(table, "17", "17", "20");
    takeBack(table);

    expect(layout(table)).toEqual({ "17": CHIP_CENTS, "20": CHIP_CENTS });
  });

  it("takes the whole bet when what's left would be under the minimum", async () => {
    const table = await rouletteTable("0", { minBetCents: CHIP_CENTS });
    pick(table, 25);
    tap(table, "17");
    pick(table, 10);
    takeBack(table);
    const above = layout(table);
    takeBack(table);

    expect([above, layout(table)]).toEqual([{ "17": 1500 }, {}]);
  });

  it("takes the whole bet when it's worth less than the chip", async () => {
    const table = await rouletteTable();
    tap(table, "17");
    pick(table, 100);
    takeBack(table);

    expect(layout(table)).toEqual({});
  });

  it("works with no credits left", async () => {
    const table = await rouletteTable();
    pick(table, 500);
    tap(table, "17", "17");
    takeBack(table);

    expect(layout(table)).toEqual({ "17": 50_000 });
  });

  it("can be undone", async () => {
    const table = await rouletteTable();
    tap(table, "17");
    takeBack(table);
    table.store.set(undoBetAtom);

    expect(layout(table)).toEqual({ "17": CHIP_CENTS });
  });

  it("leaves nothing to undo on an empty spot", async () => {
    const table = await rouletteTable();
    takeBack(table);

    expect(table.store.get(canUndoAtom)).toBe(false);
  });

  it("does nothing once bets are locked", async () => {
    const table = await lockedOut();
    takeBack(table);

    expect(layout(table)).toEqual({ "17": CHIP_CENTS });
  });

  it("says when nothing's left on the spot", async () => {
    const table = await rouletteTable();
    tap(table, "17", "20");
    takeBack(table);

    expect(table.store.get(announcementAtom)?.text).toBe(
      "Nothing on 17. 10 down in all.",
    );
  });
});

describe("Undo and Clear", () => {
  it("go back one chip at a time", async () => {
    const table = await rouletteTable();
    tap(table, "17", "20");
    table.store.set(undoBetAtom);

    expect(layout(table)).toEqual({ "17": CHIP_CENTS });
  });

  it("empty the layout", async () => {
    const table = await rouletteTable();
    tap(table, "17", "20");
    table.store.set(clearBetsAtom);

    expect(layout(table)).toEqual({});
  });

  it("bring back what Clear took", async () => {
    const table = await rouletteTable();
    tap(table, "17", "20");
    table.store.set(clearBetsAtom);
    table.store.set(undoBetAtom);

    expect(layout(table)).toEqual({ "17": CHIP_CENTS, "20": CHIP_CENTS });
  });

  it("are off with nothing down", async () => {
    const { store } = await rouletteTable();

    expect([store.get(canUndoAtom), store.get(canClearAtom)]).toEqual([
      false,
      false,
    ]);
  });
});

describe("Repeat", () => {
  it("puts down what you bet on the last spin", async () => {
    const table = await lostRound(10);
    table.store.set(repeatBetsAtom);

    expect(layout(table)).toEqual({ "17": CHIP_CENTS, red: CHIP_CENTS });
  });

  it("can be undone", async () => {
    const table = await lostRound(10);
    table.store.set(repeatBetsAtom);
    table.store.set(undoBetAtom);

    expect(layout(table)).toEqual({});
  });

  it("is off with something down", async () => {
    const table = await lostRound(10);
    tap(table, "20");

    expect(table.store.get(canRepeatAtom)).toBe(false);
  });

  it("is off when you can't pay for all of it", async () => {
    const { store } = await lostRound(500);

    expect(store.get(canRepeatAtom)).toBe(false);
  });

  it("is off before you've bet", async () => {
    const { store } = await rouletteTable();

    expect(store.get(canRepeatAtom)).toBe(false);
  });
});
