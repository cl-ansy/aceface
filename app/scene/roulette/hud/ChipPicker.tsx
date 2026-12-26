import { useAtom, useAtomValue } from "jotai";

import { CENTS_PER_CREDIT } from "@aceface/engine/blackjack";
import type { SeatNumber, TableRules } from "@aceface/engine/roulette";

import { formatCredits } from "@/lib/currency";
import { SEAT_COLORS } from "@/lib/seatColors";
import { ChipFace } from "@/scene/common/hud/ChipFace";
import {
  chipValues,
  creditsLeftAtom,
  pickedChipAtom,
} from "@/state/rouletteBets";

/** Its chips are as dark as the bar. */
const DARK_SEAT: SeatNumber = 8;

/** Every chip the table takes, in your color. The picked one is what a tap on the layout puts down. */
export function ChipPicker({
  rules,
  seat,
}: {
  rules: TableRules;
  seat: SeatNumber;
}) {
  const [picked, setPicked] = useAtom(pickedChipAtom);
  const creditsLeft = useAtomValue(creditsLeftAtom);
  return (
    <fieldset
      // Padded so a focus ring isn't cut off.
      className="bar:m-0 bar:flex-initial bar:overflow-visible bar:p-0 -my-1.5
        -ml-1.5 flex min-w-0 flex-1 [scrollbar-width:none] items-start
        justify-between gap-1.5 overflow-x-auto overscroll-x-contain p-1.5"
    >
      <legend className="sr-only">Chip</legend>
      {chipValues(rules).map((credits) => (
        <label
          key={credits}
          className="has-checked:border-accent bar:h-15 bar:w-13.5 bar:shrink
            relative flex h-14 w-12.5 min-w-0 shrink-0 cursor-pointer flex-col
            border-b-4 border-transparent"
        >
          <input
            type="radio"
            name="chip"
            className="peer absolute inset-0 cursor-pointer opacity-0"
            aria-label={formatCredits(credits * CENTS_PER_CREDIT)}
            checked={credits === picked}
            onChange={() => setPicked(credits)}
          />
          <span
            data-short={credits * CENTS_PER_CREDIT > creditsLeft}
            className="peer-focus-visible:focus-ring aspect-square w-full
              rounded-full data-[short=true]:opacity-40"
          >
            <ChipFace
              credits={credits}
              bodyColor={`color-mix(in srgb, ${SEAT_COLORS[seat]} 75%, var(--color-surface))`}
              spotColor="var(--color-chip-ink)"
              outlineColor={
                seat === DARK_SEAT ? "var(--color-edge)" : undefined
              }
            />
          </span>
        </label>
      ))}
    </fieldset>
  );
}
