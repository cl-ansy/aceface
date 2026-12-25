import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { RefCallback } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { RootState } from "@react-three/fiber";

import type { Anchor } from "@/scene/blackjack/badges/anchors";
import {
  badgePlacement,
  cameraView,
  namePlacement,
} from "@/scene/blackjack/badges/badgePlacement";
import type {
  CameraView,
  NameHold,
} from "@/scene/blackjack/badges/badgePlacement";

type Seen = Pick<RootState, "camera" | "size">;
type PinnedElement = Pick<HTMLElement, "offsetWidth" | "offsetHeight"> & {
  readonly style: Pick<CSSStyleDeclaration, "transform" | "visibility">;
};
/** Where an element goes. A name comes with what holds it on screen. */
type Spot = { readonly anchor: Anchor; readonly hold?: NameHold | undefined };

/** The elements that stay over points on the table as the camera moves, without a React render. */
export type Pins = {
  /** Places the element at once, and again on every `placeAll`. */
  readonly pin: (element: PinnedElement, spot: Spot) => void;
  readonly unpin: (element: PinnedElement) => void;
  readonly placeAll: (seen: Seen) => void;
};

function place(
  element: PinnedElement,
  { anchor, hold }: Spot,
  view: CameraView,
): void {
  const placement =
    hold === undefined
      ? badgePlacement(anchor, view)
      : namePlacement(
          anchor,
          hold,
          { width: element.offsetWidth, height: element.offsetHeight },
          view,
        );
  if (placement === null) {
    element.style.visibility = "hidden";
    return;
  }
  const { x, y, scale } = placement;
  element.style.visibility = "";
  element.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`;
}

export function createPins(getThree: () => Seen): Pins {
  const pinned = new Map<PinnedElement, Spot>();
  return {
    pin(element, spot) {
      pinned.set(element, spot);
      const { camera, size } = getThree();
      place(element, spot, cameraView(camera, size));
    },
    unpin(element) {
      pinned.delete(element);
    },
    placeAll({ camera, size }) {
      const view = cameraView(camera, size);
      for (const [element, spot] of pinned) {
        place(element, spot, view);
      }
    },
  };
}

/** Pins that follow the camera on each frame the demand frameloop renders. Always the same object. */
export function usePinned(): Pins {
  const getThree = useThree((state) => state.get);
  const [pins] = useState(() => createPins(getThree));
  useFrame(pins.placeAll);
  return pins;
}

/** The ref that keeps a plate over `anchor`. */
export function usePinRef(
  pins: Pins,
  anchor: Anchor,
  hold?: NameHold,
): RefCallback<HTMLDivElement> {
  const plate = useRef<HTMLDivElement>(null);
  const ref = useCallback(
    (element: HTMLDivElement) => {
      plate.current = element;
      return () => {
        plate.current = null;
        pins.unpin(element);
      };
    },
    [pins],
  );

  // After every commit, since the last landing can render after the final
  // frame, and new words change the width a held name is placed by.
  useLayoutEffect(() => {
    if (plate.current !== null) {
      pins.pin(plate.current, { anchor, hold });
    }
  });

  return ref;
}
