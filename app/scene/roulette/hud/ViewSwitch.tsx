import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { RootState } from "@react-three/fiber";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { LuChevronLeft, LuChevronRight } from "react-icons/lu";

import { cn } from "@/lib/utils";
import { ROULETTE_KEYS } from "@/scene/roulette/hud/shortcuts";
import { viewSwitchPlace } from "@/scene/roulette/hud/viewSwitchPlace";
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
  const { left, top } = viewSwitchPlace(
    isWheelInView,
    { width: button.offsetWidth, height: button.offsetHeight },
    {
      left: Number.parseFloat(paddingLeft) || 0,
      right: Number.parseFloat(paddingRight) || 0,
      bottom: Number.parseFloat(paddingBottom) || 0,
    },
    camera,
    size,
  );
  button.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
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
        className="caps text-side text-text focus-visible:focus-ring
          pointer-events-auto absolute top-0 left-0 flex h-11 touch-none
          items-center px-1 -outline-offset-3!"
      >
        {!isWheelInView && (
          <LuChevronLeft
            aria-hidden
            // An upright screen has the wheel at the top.
            className="-ml-1 size-6 portrait:rotate-90"
          />
        )}
        {word}
        {isWheelInView && (
          <LuChevronRight aria-hidden className="-mr-1 size-6" />
        )}
      </button>
    </div>
  );
}

/**
 * The button that looks at the wheel or back at the layout, over the
 * felt. What `ui.In` takes must stay the same element, as in SpotAmounts.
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
