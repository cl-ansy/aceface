import { spotCreditCents } from "@aceface/engine/roulette";
import type { Spot } from "@aceface/engine/roulette";

const EVEN_MONEY_NAMES: ReadonlyMap<string, string> = new Map([
  ["red", "Red"],
  ["black", "Black"],
  ["odd", "Odd"],
  ["even", "Even"],
  ["low", "1 to 18"],
  ["high", "19 to 36"],
]);

const ORDINALS: Readonly<Record<string, string>> = {
  1: "1st",
  2: "2nd",
  3: "3rd",
};

/** "17", "17 and 20" or "17, 18, 20 and 21". */
function listed(pockets: ReadonlyArray<string>): string {
  const last = pockets.at(-1) ?? "";
  return pockets.length === 1
    ? last
    : `${pockets.slice(0, -1).join(", ")} and ${last}`;
}

/** What a spot is called, by the numbers a chip there covers or the words printed on it. */
export function spotName({ id, kind, pockets }: Spot): string {
  switch (kind) {
    case "straight":
    case "split":
    case "street":
    case "corner":
      return listed(pockets);
    case "sixLine":
      return `${pockets[0]} to ${pockets.at(-1)}`;
    case "dozen":
      return `${ORDINALS[id.at(-1) ?? ""]} dozen`;
    case "column":
      return `${ORDINALS[id.at(-1) ?? ""]} column`;
    case "evenMoney":
      return EVEN_MONEY_NAMES.get(id) ?? id;
  }
}

/** What each credit wins when the ball lands in one of the spot's pockets. */
export function spotPayout({ id, pockets: [pocket] }: Spot): number {
  return pocket === undefined ? 0 : spotCreditCents(id, 1, pocket) - 1;
}

/** "17 to 1". */
export function payoutText(spot: Spot): string {
  return `${spotPayout(spot)} to 1`;
}
