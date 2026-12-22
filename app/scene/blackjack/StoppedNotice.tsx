import { useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { focusBar } from "@/scene/blackjack/barFocus";
import { connectionStatusAtom, reconnectAtom } from "@/state/blackjackAtoms";
import type { StoppedStatus } from "@/state/blackjackAtoms";

type StoppedText = {
  readonly title: string;
  readonly reason: string;
  readonly button: string;
};

export const STOPPED_TEXT: Readonly<Record<StoppedStatus, StoppedText>> = {
  tableFull: {
    title: "The table is full",
    reason:
      "There’s no room to play or watch right now. Try again in a few minutes.",
    button: "Try again",
  },
  openedElsewhere: {
    title: "You’re playing in another tab",
    reason:
      "Gambaly is open in another tab, so this one stopped. Your seat and credits are the same in both.",
    button: "Play here",
  },
  signInFailed: {
    title: "We couldn’t let you in",
    reason:
      "Signing you in as a guest didn’t work. Check your connection and try again.",
    button: "Try again",
  },
};

/** In place of the seat's controls: why you're not at the table, and one button to try again. */
export function StoppedNotice({ stopped }: { stopped: StoppedStatus }) {
  const isTrying = useAtomValue(connectionStatusAtom) !== stopped;
  const reconnect = useSetAtom(reconnectAtom);
  const { reason, button } = STOPPED_TEXT[stopped];
  return (
    <div className="flex items-center gap-3">
      <p role="alert" className="text-text-muted min-w-0 flex-1 text-sm">
        {isTrying ? "Trying again…" : reason}
      </p>
      <Button
        className="h-12 shrink-0 px-4 py-0 text-base sm:h-14"
        disabled={isTrying}
        onClick={() => {
          reconnect();
          focusBar();
        }}
      >
        {button}
      </Button>
    </div>
  );
}
