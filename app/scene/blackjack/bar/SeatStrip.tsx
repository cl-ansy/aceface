import { useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { hasLobbyKeyAtom } from "@/scene/common/hud/BarBody";
import { BarIcon } from "@/scene/common/hud/BarIcon";
import { focusBar } from "@/lib/barFocus";
import { rejectionText } from "@/scene/common/hud/rejectionText";
import { TABLE_KEYS } from "@/scene/blackjack/bar/shortcuts";
import type { SideAction } from "@/scene/common/hud/sideAction";
import {
  canSendAtom,
  rejectionAtom,
  sendIntentAtom,
} from "@/state/blackjackAtoms";

/** Two of these and their gap fill the bar's side from `wide`. */
const SIDE_KEY = "bar:min-w-side-key wide:h-15";

/** Keeps a long label clear of the key's letter. */
const LETTERED = "pointer-fine:bar:pr-7 pointer-fine:bar:pl-2";

/**
 * What the round is waiting for and the side actions: in the bar, left and
 * right of the keys, from `wide`, and in a row on the table just above it
 * under that. The two cells dissolve into that row, and `order` lines it up.
 */
export function SeatStrip({
  title,
  isTitleOnTable,
  isBuildingBet,
  canSitOut,
  canLeave,
  sideActions,
}: {
  /** Null when there's nothing to say, or a phone's bar says it. */
  title: string | null;
  /** Whether the title has a plate under `wide`, or only screen readers get it there. */
  isTitleOnTable: boolean;
  isBuildingBet: boolean;
  canSitOut: boolean;
  canLeave: boolean;
  /** Surrender, Clear, Bankruptcy or a new guest, whichever there is now. */
  sideActions: ReadonlyArray<SideAction>;
}) {
  const canSend = useAtomValue(canSendAtom);
  const rejection = useAtomValue(rejectionAtom);
  const sendIntent = useSetAtom(sendIntentAtom);
  const hasLobbyKey = useAtomValue(hasLobbyKeyAtom);
  // Leave never moves into the first place, where a double tap on what was
  // there would land on it. Under `wide` the title's plate can hold it.
  const holdsFirstPlace = canLeave && sideActions.length === 0;
  return (
    <div
      className="bar:px-safe-4 px-safe-2 wide:contents relative flex min-h-13
        items-start gap-2 pb-2"
    >
      <div
        className={cn(
          `wide:order-1 wide:flex wide:h-15 wide:min-w-0 wide:items-center
          wide:gap-2 contents`,
          hasLobbyKey && "wide:pl-26",
        )}
      >
        {title !== null && (
          <div
            className={cn(
              `caps text-side-phone wide:text-state bg-surface wide:min-w-0
              wide:flex-1 wide:p-0 wide:pb-lip max-wide:pointer-events-auto
              max-wide:bar:min-w-side-key max-wide:mt-px max-wide:flex
              max-wide:h-9 max-wide:min-w-side-key-short max-wide:items-center
              max-wide:justify-center max-wide:px-3 max-wide:whitespace-nowrap`,
              // Where Sit out was, which leaves the other keys in their places.
              isBuildingBet && "max-wide:order-3 max-wide:ml-auto",
              !isTitleOnTable && "max-wide:sr-only",
              rejection && "wide:sr-only",
            )}
          >
            {title}
          </div>
        )}
        {/* Always here, since a screen reader only reads changes to a live
            region it already knows. Above the row it has no left, which
            starts it where the row does. */}
        <div
          role="status"
          className="text-error bg-surface max-wide:pointer-events-auto
            max-wide:absolute max-wide:bottom-full max-wide:z-20 max-wide:px-3
            max-wide:py-1.75 wide:flex-1 wide:pb-lip empty:sr-only"
        >
          {rejection && (
            <span key={rejection.id}>{rejectionText(rejection)}</span>
          )}
        </div>
        {canSitOut && (
          <Button
            variant="side"
            size="side"
            className={cn(
              SIDE_KEY,
              `max-wide:pointer-events-auto max-wide:order-4 max-wide:ml-auto
              min-w-21`,
              LETTERED,
            )}
            shortcut={TABLE_KEYS.sitOut}
            disabled={!canSend}
            onClick={() => sendIntent({ type: "sitOut" })}
          >
            Sit out
          </Button>
        )}
      </div>
      <div
        className="max-wide:pointer-events-auto max-wide:order-2 wide:order-3
          flex gap-2"
      >
        {sideActions.map((action) =>
          action.Icon !== undefined ? (
            // As wide as a key, so Leave stays where it is.
            <div
              key={action.label}
              className={cn(
                SIDE_KEY,
                "min-w-side-key-short wide:items-center wide:justify-end flex",
              )}
            >
              <BarIcon
                label={action.label}
                Icon={action.Icon}
                disabled={action.disabled}
                onClick={action.onClick}
              />
            </div>
          ) : (
            <Button
              key={action.label}
              variant="side"
              size="side"
              className={cn(
                SIDE_KEY,
                "min-w-side-key-short",
                action.letter && LETTERED,
              )}
              shortcut={action.letter}
              isHinted={action.isHinted}
              disabled={action.disabled}
              onClick={action.onClick}
            >
              {action.label}
            </Button>
          ),
        )}
        {holdsFirstPlace && (
          <div
            aria-hidden
            className={cn(
              SIDE_KEY,
              "min-w-side-key-short",
              title !== null &&
                isTitleOnTable &&
                !isBuildingBet &&
                "max-wide:hidden",
            )}
          />
        )}
        {canLeave && (
          <Button
            variant="side"
            size="side"
            className={cn(SIDE_KEY, "min-w-18", LETTERED)}
            shortcut={TABLE_KEYS.leave}
            disabled={!canSend}
            onClick={() => {
              sendIntent({ type: "leave" });
              focusBar();
            }}
          >
            Leave
          </Button>
        )}
      </div>
    </div>
  );
}
