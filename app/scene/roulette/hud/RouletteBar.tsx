import { useAtomValue, useSetAtom } from "jotai";

import { CENTS_PER_CREDIT } from "@aceface/engine/blackjack";

import { Button } from "@/components/ui/Button";
import { formatNet } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { barText } from "@/scene/roulette/hud/barText";
import { caughtUpAtom, heldSeatAtom } from "@/state/game";
import {
  displayedRouletteViewAtom,
  seatStakeCents,
} from "@/state/rouletteAtoms";
import { canSendAtom, sendActionAtom } from "@/state/sending";
import { balanceCentsAtom } from "@/state/wallet";

const BET_CENTS = 10 * CENTS_PER_CREDIT;
const RED_BET = { type: "setBets", bets: { red: BET_CENTS } } as const;

function netTone(netCents: number): string {
  if (netCents === 0) {
    return "";
  }
  return netCents > 0
    ? "bg-accent text-accent-text px-2"
    : "bg-loss text-loss-text px-2";
}

/** What the table is waiting for or the last spin's number, and the two keys that play a spin. */
export function RouletteBar() {
  const view = useAtomValue(displayedRouletteViewAtom);
  const held = useAtomValue(heldSeatAtom);
  const balanceCents = useAtomValue(balanceCentsAtom) ?? 0;
  const isCaughtUp = useAtomValue(caughtUpAtom);
  const canSend = useAtomValue(canSendAtom);
  const sendAction = useSetAtom(sendActionAtom);
  if (view === null) {
    return null;
  }
  const seat = held?.seat ?? null;
  const { title, netCents } = barText(view, seat);
  const canAct = held !== null && isCaughtUp && canSend;
  const hasBet = seat !== null && seatStakeCents(view, seat) > 0;
  return (
    <section
      aria-label="Your seat"
      // Laid out as blackjack's: from `wide` this is the bar, and under that
      // only the keys' part is, with the plate on the table above it.
      className="wide:pointer-events-auto wide:bg-surface wide:grid
        wide:grid-cols-[minmax(0,1fr)_var(--spacing-keys)_minmax(0,1fr)]
        wide:items-center wide:gap-4 wide:px-4 wide:pt-3
        wide:pb-[max(0.5rem,env(safe-area-inset-bottom))] shrink-0"
    >
      <div
        className="bar:max-wide:px-safe-4 max-wide:px-safe-2 max-wide:pb-2 flex"
      >
        <div
          className="caps text-side-phone wide:text-state bg-surface
            max-wide:h-9 max-wide:px-3 wide:pb-lip flex items-center gap-2
            whitespace-nowrap"
        >
          {title}
          {netCents !== null && (
            <span className={cn("py-0.5", netTone(netCents))}>
              {formatNet(netCents)}
            </span>
          )}
        </div>
      </div>
      <div
        className="max-wide:pointer-events-auto max-wide:bg-surface
          max-wide:px-safe-2 max-wide:pt-3
          max-wide:pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div className="bar:mx-auto bar:max-w-keys grid grid-cols-2 gap-2">
          <Button
            variant="side"
            disabled={!canAct || hasBet || balanceCents < BET_CENTS}
            onClick={() => sendAction(RED_BET)}
          >
            Bet 10 on red
          </Button>
          <Button
            disabled={!canAct || !held.actions.includes("ready")}
            onClick={() => sendAction({ type: "ready" })}
          >
            Spin
          </Button>
        </div>
      </div>
    </section>
  );
}
