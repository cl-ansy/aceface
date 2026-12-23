import { useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { focusBar } from "@/scene/blackjack/barFocus";
import { accountDialogAtom, playAsGuestAtom } from "@/state/accountAtoms";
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
    reason: "Signing you in as a guest didn’t work. Try again in a moment.",
    button: "Try again",
  },
  signedOut: {
    title: "You’re signed out",
    reason:
      "Sign in to play with your credits, or play as a guest with new ones.",
    button: "Sign in",
  },
};

/** In place of the seat's controls: why you're not at the table, and what to do about it. */
export function StoppedNotice({ stopped }: { stopped: StoppedStatus }) {
  const isTrying = useAtomValue(connectionStatusAtom) !== stopped;
  const reconnect = useSetAtom(reconnectAtom);
  const setAccountDialogOpen = useSetAtom(accountDialogAtom);
  const playAsGuest = useSetAtom(playAsGuestAtom);
  const isSignedOut = stopped === "signedOut";
  const { reason, button } = STOPPED_TEXT[stopped];
  return (
    <div
      className={cn(
        "flex items-center gap-3",
        isSignedOut && "max-sm:flex-wrap",
      )}
    >
      <p
        role="alert"
        className={cn(
          "text-text-muted min-w-0 flex-1 text-sm",
          isSignedOut && "max-sm:basis-full",
        )}
      >
        {isTrying ? "Trying again…" : reason}
      </p>
      {isSignedOut && (
        <Button
          variant="neutral"
          className="h-12 shrink-0 px-4 py-0 text-base sm:h-14"
          disabled={isTrying}
          onClick={() => {
            playAsGuest();
            focusBar();
          }}
        >
          Play as a guest
        </Button>
      )}
      <Button
        className="h-12 shrink-0 px-4 py-0 text-base sm:h-14"
        disabled={isTrying}
        onClick={() => {
          if (isSignedOut) {
            setAccountDialogOpen(true);
            return;
          }
          reconnect();
          focusBar();
        }}
      >
        {button}
      </Button>
    </div>
  );
}
