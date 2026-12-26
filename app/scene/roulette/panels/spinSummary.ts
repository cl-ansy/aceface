import { POCKETS } from "@aceface/engine/roulette";
import type { Pocket } from "@aceface/engine/roulette";

import type { FactGroup } from "@/scene/common/panels/FactList";
import { pocketColor } from "@/scene/roulette/pocketText";
import type { PocketColor } from "@/scene/roulette/pocketText";

/** More numbers than this with the same count are counted, not named. */
const MAX_NAMED = 6;

const FEW_TIMES: Readonly<Record<number, string>> = { 1: "once", 2: "twice" };

function timesText(count: number): string {
  return FEW_TIMES[count] ?? `${count} times`;
}

function pocketsText(pockets: ReadonlyArray<Pocket>): string {
  return pockets.length > MAX_NAMED
    ? `${pockets.length} numbers`
    : pockets.join(", ");
}

/** How often each color and number came up in these spins. */
export function spinSummary(pastPockets: ReadonlyArray<Pocket>): FactGroup {
  const spins = pastPockets.length;
  const timesOf = (pocket: Pocket) =>
    pastPockets.filter((each) => each === pocket).length;
  const colorCount = (color: PocketColor) =>
    pastPockets.filter((each) => pocketColor(each) === color).length;
  const counts = POCKETS.map(timesOf);
  const most = Math.max(...counts);
  const least = Math.min(...counts);
  const pocketsAt = (count: number) =>
    pocketsText(POCKETS.filter((_, index) => counts[index] === count));
  return {
    title: spins === 1 ? "Last spin" : `Last ${spins} spins`,
    rows: [
      { label: "Red", value: String(colorCount("red")) },
      { label: "Black", value: String(colorCount("black")) },
      { label: "Number 0", value: String(timesOf("0")) },
      { label: "Number 00", value: String(timesOf("00")) },
      { label: "Most often", note: timesText(most), value: pocketsAt(most) },
      least === 0
        ? { label: "Never", value: pocketsAt(least) }
        : {
            label: "Least often",
            note: timesText(least),
            value: pocketsAt(least),
          },
    ],
  };
}
