import { expect, it } from "vitest";

import { SEAT_NUMBERS } from "@aceface/engine/roulette";

import { lastSpinAtom, yourSeatAtom } from "@/state/rouletteAtoms";
import { canJoinAtom, joinAtom, MAX_SITS } from "@/state/rouletteSeats";
import { rejectionAtom, sentMessageAtom } from "@/state/sending";
import { lostSeatAtom } from "@/state/table";
import { watchedRoulette } from "@/state/testing/rouletteTable";
import { fakeClock } from "@/state/testing/sharedTable";
import { balanceCentsAtom } from "@/state/wallet";
import {
  BALL_LANDS_MS,
  WHEEL_STOPS_MS,
} from "@/scene/roulette/timeline/timing";

fakeClock();

async function watching(taken: Parameters<typeof watchedRoulette>[0]) {
  const table = watchedRoulette(taken);
  await table.wait(0);
  return table;
}

it("asks for the first empty seat", async () => {
  const { store, asked } = await watching([1, 2, 4]);

  store.set(joinAtom);

  expect(asked()).toEqual([3]);
});

it("asks once however often you press", async () => {
  const { store, asked } = await watching([]);

  store.set(joinAtom);
  store.set(joinAtom);

  expect(asked()).toEqual([1]);
});

it("tries the next seat when someone took the first", async () => {
  const { store, asked, refuse } = await watching([1]);
  store.set(joinAtom);

  await refuse("seatTaken");

  expect(asked()).toEqual([2, 3]);
});

it("says nothing while it tries the next one", async () => {
  const { store, refuse } = await watching([1]);
  store.set(joinAtom);

  await refuse("seatTaken");

  expect([store.get(rejectionAtom), store.get(sentMessageAtom)]).toEqual([
    null,
    { kind: "sit" },
  ]);
});

it("skips a seat it heard was taken before its refusal", async () => {
  const { store, table, hear, asked, refuse } = await watching([1]);
  store.set(joinAtom);
  await hear(table.seatOther(2));
  await hear(table.seatOther(3));

  await refuse("seatTaken");

  expect(asked()).toEqual([2, 4]);
});

it("gives up after three seats and says so", async () => {
  const { store, asked, refuse } = await watching([]);
  store.set(joinAtom);
  for (let sit = 0; sit < MAX_SITS; sit += 1) {
    await refuse("seatTaken");
  }

  expect([asked(), store.get(rejectionAtom)?.reason]).toEqual([
    [1, 2, 3],
    "seatTaken",
  ]);
});

it("starts over at the first empty seat on the next press", async () => {
  const { store, asked, refuse } = await watching([]);
  store.set(joinAtom);
  for (let sit = 0; sit < MAX_SITS; sit += 1) {
    await refuse("seatTaken");
  }

  store.set(joinAtom);

  expect(asked()).toEqual([1, 2, 3, 1]);
});

it("doesn't try again when the table is busy", async () => {
  const { store, asked, refuse } = await watching([]);
  store.set(joinAtom);

  await refuse("tableBusy");

  expect([asked(), store.get(rejectionAtom)?.reason]).toEqual([
    [1],
    "tableBusy",
  ]);
});

it("is off with every seat taken", async () => {
  const { store } = await watching(SEAT_NUMBERS);

  expect(store.get(canJoinAtom)).toBe(false);
});

it("is off while another table has your credits", async () => {
  const { store, report } = await watching([]);

  await report({ balanceCents: 0, tableId: "main" });

  expect(store.get(canJoinAtom)).toBe(false);
});

it("is off with too little to bet", async () => {
  const { store, report } = await watching([]);

  await report({ balanceCents: 99 });

  expect(store.get(canJoinAtom)).toBe(false);
});

it("is off while the link is down", async () => {
  const { store, status } = await watching([]);

  status("reconnecting");

  expect(store.get(canJoinAtom)).toBe(false);
});

it("takes down why you lost your last seat", async () => {
  const { store } = await watching([]);
  store.set(lostSeatAtom, { balanceCents: 0 });

  store.set(joinAtom);

  expect(store.get(lostSeatAtom)).toBeNull();
});

/** Someone in seat 2 loses a bet on red and leaves, and you take their seat. */
async function inTheirSeat() {
  const table = await watching([2]);
  const { hear } = table;
  await hear(table.table.act(2, { type: "setBets", bets: { red: 1000 } }));
  for (const message of table.table.spin("17")) {
    await hear(message);
  }
  await table.wait(BALL_LANDS_MS);
  await hear(table.table.act(2, { type: "leave" }));
  await hear(table.table.seatYou(2));
  return table;
}

it("doesn't show you what the last player in your seat lost", async () => {
  const { store } = await inTheirSeat();

  expect(store.get(lastSpinAtom)).toEqual({ pocket: "17", netCents: null });
});

/** Your page loads again, and the table sends it where things stand. */
async function reloaded({ table }: ReturnType<typeof watchedRoulette>) {
  const page = watchedRoulette([]);
  await page.hear(table.snapshot());
  return page;
}

it("doesn't take the last player's loss for yours on a reload", async () => {
  const { store } = await reloaded(await inTheirSeat());

  expect(store.get(lastSpinAtom)).toEqual({ pocket: "17", netCents: null });
});

it("still shows what you lost on a reload", async () => {
  const table = await watching([]);
  await table.hear(table.table.seatYou(2));
  await table.hear(
    table.table.act(2, { type: "setBets", bets: { red: 1000 } }),
  );
  await table.hear(table.table.expire());

  const { store } = await reloaded(table);

  expect(store.get(lastSpinAtom)).toEqual({ pocket: "0", netCents: -1000 });
});

it("keeps your balance as it was when you join while a ball rolls", async () => {
  const table = await watching([2]);
  await table.hear(
    table.table.act(2, { type: "setBets", bets: { red: 1000 } }),
  );
  for (const message of table.table.spin("17")) {
    await table.hear(message);
  }
  table.store.set(joinAtom);

  await table.hear(table.table.seatYou(1));
  await table.report({ balanceCents: 0, tableId: "roulette" });

  expect([
    table.store.get(yourSeatAtom),
    table.store.get(balanceCentsAtom),
  ]).toEqual([1, 100_000]);
  await table.wait(WHEEL_STOPS_MS);
  expect(table.store.get(balanceCentsAtom)).toBe(100_000);
});
