import { useState } from "react";
import type { KeyboardEvent } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import { SPOTS } from "@aceface/engine/roulette";
import type { Spot } from "@aceface/engine/roulette";

import { formatAmount } from "@/lib/currency";
import { spotToward } from "@/lib/rouletteSpots";
import type { LayoutDirection } from "@/lib/rouletteSpots";
import { isUpright } from "@/scene/roulette/camera/views";
import { payoutText, spotName } from "@/scene/roulette/hud/spotText";
import {
  focusedSpotAtom,
  isBettingOpenAtom,
  layoutBetsAtom,
  placeChipAtom,
  pointerSpotAtom,
  takeChipBackAtom,
} from "@/state/rouletteBets";

const GROUPS: ReadonlyArray<{
  readonly name: string;
  readonly kind: Spot["kind"];
}> = [
  { name: "Numbers", kind: "straight" },
  { name: "Splits", kind: "split" },
  { name: "Streets", kind: "street" },
  { name: "Corners", kind: "corner" },
  { name: "Six lines", kind: "sixLine" },
  { name: "Dozens", kind: "dozen" },
  { name: "Columns", kind: "column" },
  { name: "Even money", kind: "evenMoney" },
];

const FIRST_SPOT = "0";

/** Which way each arrow goes across the layout, seen from the players' side. */
const ARROWS: ReadonlyMap<string, LayoutDirection> = new Map([
  ["ArrowRight", { x: 1, z: 0 }],
  ["ArrowLeft", { x: -1, z: 0 }],
  ["ArrowUp", { x: 0, z: -1 }],
  ["ArrowDown", { x: 0, z: 1 }],
]);

/** An upright screen has the zeros at the top. */
function turned({ x, z }: LayoutDirection): LayoutDirection {
  return { x: z, z: -x };
}

const TAKE_BACK_KEY = "Backspace";

/** The keys that put a chip down or take one back. */
const CHIP_KEYS: ReadonlySet<string> = new Set(["Enter", " ", TAKE_BACK_KEY]);

/**
 * The layout for a keyboard and a screen reader: a button for each spot that
 * no one sees, since the print is on the felt. The numbers its focus lights
 * there and the bar's line are its focus mark.
 */
export function LayoutButtons() {
  const [tabStop, setTabStop] = useState(FIRST_SPOT);
  const bets = useAtomValue(layoutBetsAtom);
  const isOpen = useAtomValue(isBettingOpenAtom);
  const setFocusedSpot = useSetAtom(focusedSpotAtom);
  const setPointerSpot = useSetAtom(pointerSpotAtom);
  const placeChip = useSetAtom(placeChipAtom);
  const takeChipBack = useSetAtom(takeChipBackAtom);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // Such as Alt and an arrow, which goes back a page.
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    // A held key would move a chip for each repeat.
    if (event.repeat && CHIP_KEYS.has(event.key)) {
      event.preventDefault();
      return;
    }
    if (event.key === TAKE_BACK_KEY) {
      event.preventDefault();
      takeChipBack(tabStop);
      return;
    }
    const arrow = ARROWS.get(event.key);
    if (arrow === undefined) {
      return;
    }
    event.preventDefault();
    const isTurned = isUpright({
      width: window.innerWidth,
      height: window.innerHeight,
    });
    const next = spotToward(tabStop, isTurned ? turned(arrow) : arrow);
    if (next !== null) {
      event.currentTarget
        .querySelector<HTMLElement>(`[data-spot="${next.id}"]`)
        ?.focus();
    }
  }

  return (
    <div
      role="group"
      aria-label="Layout"
      className="sr-only"
      onKeyDown={onKeyDown}
    >
      {GROUPS.map(({ name, kind }) => (
        <div key={kind} role="group" aria-label={name}>
          {SPOTS.filter((spot) => spot.kind === kind).map((spot) => {
            const downCents = bets[spot.id] ?? 0;
            const pays = `${spotName(spot)}, pays ${payoutText(spot)}`;
            return (
              <button
                key={spot.id}
                type="button"
                data-spot={spot.id}
                tabIndex={spot.id === tabStop ? 0 : -1}
                aria-disabled={!isOpen}
                onFocus={() => {
                  setTabStop(spot.id);
                  setFocusedSpot(spot);
                  // A mouse lying on the layout would keep its own spot lit.
                  setPointerSpot(null);
                }}
                onBlur={() => setFocusedSpot(null)}
                onClick={() => placeChip(spot.id)}
              >
                {downCents === 0
                  ? pays
                  : `${pays}, ${formatAmount(downCents)} down`}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
