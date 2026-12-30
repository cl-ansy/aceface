import { expect, it } from "vitest";

import { statsSummary } from "@/scene/roulette/panels/statsText";

it("has your spins, with a sign on the net", () => {
  const { title, rows } = statsSummary({
    spins: 1200,
    wageredCents: 1_234_500,
    netCents: 7550,
    biggestWinCents: 350_000,
  });

  expect(title).toBe("Your spins this visit");
  expect(rows.map(({ label, value }) => [label, value])).toEqual([
    ["Spins played", "1,200"],
    ["Total wagered", "12,345 credits"],
    ["Net", "+75.50 credits"],
    ["Biggest net win", "3,500 credits"],
  ]);
});
