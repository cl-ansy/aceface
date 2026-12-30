import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { RootState } from "@react-three/fiber";
import { useAtomValue, useSetAtom, useStore } from "jotai";

import { cn } from "@/lib/utils";
import { ROULETTE_KEYS } from "@/scene/roulette/hud/shortcuts";
import {
  freeArea,
  viewSwitchPlace,
} from "@/scene/roulette/hud/viewSwitchPlace";
import { ui } from "@/scene/ui";
import { isTableShownAtom } from "@/state/lobbyScene";
import { isWheelInViewAtom, switchViewAtom } from "@/state/rouletteAtoms";

type Seen = Pick<RootState, "camera" | "size">;

function place(
  button: HTMLButtonElement,
  isWheelInView: boolean,
  { camera, size }: Seen,
): void {
  const layer = button.parentElement;
  if (layer === null) {
    return;
  }
  camera.updateMatrixWorld();
  const { paddingLeft, paddingRight, paddingBottom } = getComputedStyle(layer);
  const { left, top, notchSide, notch } = viewSwitchPlace(
    isWheelInView,
    { width: button.offsetWidth, height: button.offsetHeight },
    freeArea(size, {
      left: Number.parseFloat(paddingLeft) || 0,
      right: Number.parseFloat(paddingRight) || 0,
      bottom: Number.parseFloat(paddingBottom) || 0,
    }),
    camera,
    size,
  );
  button.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  button.dataset.notch = notchSide;
  button.style.setProperty("--notch", `${notch}px`);
}

function SwitchButton({
  buttonRef,
  getThree,
}: {
  readonly buttonRef: RefObject<HTMLButtonElement | null>;
  readonly getThree: () => Seen;
}) {
  const isWheelInView = useAtomValue(isWheelInViewAtom);
  const isTableShown = useAtomValue(isTableShownAtom);
  const switchView = useSetAtom(switchViewAtom);
  const word = isWheelInView ? "Layout" : "Wheel";

  // The word changes its width.
  useLayoutEffect(() => {
    if (buttonRef.current !== null) {
      place(buttonRef.current, isWheelInView, getThree());
    }
  }, [buttonRef, getThree, isWheelInView]);

  return (
    <div
      className={cn(
        `pointer-events-none fixed inset-0 -z-10 overflow-clip
        pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)]
        pl-[env(safe-area-inset-left)]`,
        !isTableShown && "invisible",
      )}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={`Look at the ${word.toLowerCase()}`}
        aria-keyshortcuts={ROULETTE_KEYS.switchView}
        onClick={switchView}
        className="group caps text-amount-other
          [@media(height>=480px)]:text-side-phone
          bar:[@media(height>=480px)]:text-side bg-surface border-edge text-text
          focus-visible:focus-ring bar:[@media(height>=480px)]:px-3
          pointer-events-auto absolute top-0 left-0 flex h-11 min-w-11
          touch-none items-center justify-center gap-2 border px-0.5
          -outline-offset-3! [@media(height>=480px)]:px-1"
      >
        <span
          aria-hidden
          // Behind, or it would cut the focus ring.
          className="bg-surface border-edge pointer-events-none absolute -z-10
            size-3 rotate-45 group-data-[notch=bottom]:bottom-0
            group-data-[notch=bottom]:left-(--notch)
            group-data-[notch=bottom]:-translate-x-1/2
            group-data-[notch=bottom]:translate-y-1/2
            group-data-[notch=bottom]:border-r
            group-data-[notch=bottom]:border-b
            group-data-[notch=left]:top-(--notch) group-data-[notch=left]:left-0
            group-data-[notch=left]:-translate-1/2
            group-data-[notch=left]:border-b group-data-[notch=left]:border-l
            group-data-[notch=right]:top-(--notch)
            group-data-[notch=right]:right-0
            group-data-[notch=right]:translate-x-1/2
            group-data-[notch=right]:-translate-y-1/2
            group-data-[notch=right]:border-t group-data-[notch=right]:border-r
            group-data-[notch=top]:top-0 group-data-[notch=top]:left-(--notch)
            group-data-[notch=top]:-translate-1/2
            group-data-[notch=top]:border-t group-data-[notch=top]:border-l"
        />
        <span className="relative">{word}</span>
        <span
          aria-hidden
          className="text-key-hint text-text-muted
            pointer-fine:bar:[@media(height>=480px)]:block relative hidden"
        >
          {ROULETTE_KEYS.switchView}
        </span>
      </button>
    </div>
  );
}

/**
 * The button that looks at the wheel or back at the layout, beside what it
 * shows. What `ui.In` takes must stay the same element, as in SpotAmounts.
 */
export default function ViewSwitch() {
  const getThree = useThree((state) => state.get);
  const store = useStore();
  const button = useRef<HTMLButtonElement>(null);

  useFrame((state) => {
    if (button.current !== null) {
      place(button.current, store.get(isWheelInViewAtom), state);
    }
  });

  return (
    <ui.In>
      <SwitchButton buttonRef={button} getThree={getThree} />
    </ui.In>
  );
}
