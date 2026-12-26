import { RED_POCKETS } from "@aceface/engine/roulette";
import type { Pocket } from "@aceface/engine/roulette";

export type PocketColor = "red" | "black" | "green";

export function pocketColor(pocket: Pocket): PocketColor {
  if (pocket === "0" || pocket === "00") {
    return "green";
  }
  return RED_POCKETS.includes(pocket) ? "red" : "black";
}

/** "17 black", as a dealer calls it. */
export function pocketText(pocket: Pocket): string {
  return `${pocket} ${pocketColor(pocket)}`;
}
