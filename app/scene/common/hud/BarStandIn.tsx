import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { atom, useAtomValue, useSetAtom } from "jotai";

import { BAR_ID, focusBar } from "@/lib/barFocus";
import { useArrivalFocus } from "@/lib/useArrivalFocus";
import { cn } from "@/lib/utils";
import { LobbyKey } from "@/scene/common/hud/BarBody";
import { hasSceneFailedAtom } from "@/scene/common/scenes/SceneFailed";
import { accountAtom } from "@/state/accountAtoms";
import { heldSeatAtom } from "@/state/game";
import { isLobbyOfferedAtom } from "@/state/switching";

/** How long a table can take to load before you can leave your seat without it. A model's request can hang and never fail. */
export const SCENE_LATE_MS = 20_000;

/** Whether the game's own bar is on screen. */
const isBarShownAtom = atom(false);

/** For a game's bar to say it's there, which takes the stand-in down. */
export function useBarShown(isShown: boolean): void {
  const setIsShown = useSetAtom(isBarShownAtom);
  useLayoutEffect(() => {
    setIsShown(isShown);
    return () => setIsShown(false);
  }, [isShown, setIsShown]);
}

/** Whether you can leave your seat from here, since Leave may never come: the scene has failed, or is so late that it may have hung. */
function useSeatNeedsLobby(): boolean {
  const isSeated = useAtomValue(heldSeatAtom) !== null;
  const hasFailed = useAtomValue(hasSceneFailedAtom);
  const [isLate, setIsLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsLate(true), SCENE_LATE_MS);
    return () => clearTimeout(timer);
  }, []);
  return isSeated && (hasFailed || isLate);
}

function StandIn({ className }: { className: string }) {
  const hasAccount = useAtomValue(accountAtom) !== null;
  const isLobbyOffered = useAtomValue(isLobbyOfferedAtom);
  const seatNeedsLobby = useSeatNeedsLobby();
  const ref = useRef<HTMLElement>(null);
  useArrivalFocus();
  useLayoutEffect(() => {
    const standIn = ref.current;
    return () => {
      if (standIn?.contains(document.activeElement)) {
        // Both are in the page for a moment, and the game's is to be found.
        standIn.removeAttribute("id");
        focusBar();
      }
    };
  }, []);
  return (
    <section
      ref={ref}
      id={BAR_ID}
      tabIndex={-1}
      aria-label="Your seat"
      className={cn("group relative shrink-0 outline-none", className)}
    >
      <div
        className="group-focus-visible:focus-ring bg-surface px-safe-2
          pointer-events-auto relative pt-3
          pb-[max(0.5rem,env(safe-area-inset-bottom))] -outline-offset-3!"
      >
        <div aria-hidden className="bg-line absolute inset-x-0 top-0 h-1" />
        <div className="bar:min-h-15 flex min-h-14">
          {hasAccount && (isLobbyOffered || seatNeedsLobby) && <LobbyKey />}
        </div>
      </div>
    </section>
  );
}

/**
 * The bar with only Lobby in it, while the game's own isn't there. That one is
 * in the Canvas's tree, so it comes with the models and the table's first
 * view, and never comes without WebGL.
 */
export function BarStandIn({
  className,
}: {
  /** The room the game's bar has above its keys under `wide`, so nothing moves as it comes. */
  className: string;
}) {
  return useAtomValue(isBarShownAtom) ? null : (
    <StandIn className={className} />
  );
}
