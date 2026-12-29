import { useState } from "react";
import { Vector3 } from "three";
import type { RootState } from "@react-three/fiber";
import { useFrame, useThree } from "@react-three/fiber";
import { useAtomValue } from "jotai";

import { SEAT_COLORS } from "@/lib/seatColors";
import { cn } from "@/lib/utils";
import { layoutChipsAtom } from "@/scene/roulette/pieces/layoutChips";
import type { SpotAmount } from "@/scene/roulette/pieces/layoutChips";
import { ui } from "@/scene/ui";
import { isTableShownAtom } from "@/state/lobbyScene";

const point = new Vector3();

function place(
  element: HTMLElement,
  { x, y, z }: SpotAmount,
  { camera, size }: Pick<RootState, "camera" | "size">,
): void {
  camera.updateMatrixWorld();
  point.set(x, y, z).project(camera);
  const left = ((point.x + 1) / 2) * size.width;
  const top = ((1 - point.y) / 2) * size.height;
  element.style.transform = `translate(${left}px, ${top}px) translate(-50%, -50%)`;
}

type ShownLabels = Map<HTMLElement, SpotAmount>;

/** What you have on each spot, over your chip and edged in its color, which the plate hides on a phone. A screen reader gets it from the layout's buttons. */
function AmountLabels({
  shown,
  getThree,
}: {
  shown: ShownLabels;
  getThree: () => RootState;
}) {
  const { amounts } = useAtomValue(layoutChipsAtom);
  const isTableShown = useAtomValue(isTableShownAtom);
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none fixed inset-0 -z-10 overflow-clip",
        !isTableShown && "invisible",
      )}
    >
      {amounts.map((amount) => (
        <span
          key={amount.spotId}
          // A new function each time, so a label follows its amount.
          ref={(element) => {
            if (element === null) {
              return;
            }
            shown.set(element, amount);
            place(element, amount, getThree());
            return () => {
              shown.delete(element);
            };
          }}
          style={{ borderColor: SEAT_COLORS[amount.seat] }}
          className={cn(
            `caps text-spot-phone absolute top-0 left-0 min-w-5 rounded-full
            border-2 px-0.5 py-px text-center`,
            amount.isWin
              ? "bg-accent text-accent-text"
              : "bg-chip-badge text-chip-ink bar:text-spot",
          )}
        >
          {amount.text}
        </span>
      ))}
    </div>
  );
}

/**
 * Keeps each amount over its chip as the camera moves. What `ui.In` takes must
 * stay the same element: each new one goes to the end of the HUD, and React
 * builds the bar and the layout's buttons again, which drops their focus.
 */
export default function SpotAmounts() {
  const getThree = useThree((state) => state.get);
  const [shown] = useState<ShownLabels>(() => new Map());

  useFrame((state) => {
    for (const [element, amount] of shown) {
      place(element, amount, state);
    }
  });

  return (
    <ui.In>
      <AmountLabels shown={shown} getThree={getThree} />
    </ui.In>
  );
}
