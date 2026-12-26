import { POCKETS } from "@aceface/engine/roulette";
import type { Pocket } from "@aceface/engine/roulette";

import type { FactGroup } from "@/scene/common/panels/FactList";
import { pocketColor } from "@/scene/roulette/pocketText";
import type { PocketColor } from "@/scene/roulette/pocketText";

/** More numbers than this with the same count are counted, not named. */
const MAX_NAMED = 6;

const FEW_TIMES = ["never", "once", "twice"];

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
  const rowAt = (label: string, count: number) => ({
    label,
    note: timesText(count),
    value: pocketsText(POCKETS.filter((_, index) => counts[index] === count)),
  });
  return {
    title: spins === 1 ? "Last spin" : `Last ${spins} spins`,
    rows: [
      { label: "Red", value: String(colorCount("red")) },
      { label: "Black", value: String(colorCount("black")) },
      { label: "0", value: String(timesOf("0")) },
      { label: "00", value: String(timesOf("00")) },
      rowAt("Most often", Math.max(...counts)),
      rowAt("Least often", Math.min(...counts)),
    ],
  };
}
