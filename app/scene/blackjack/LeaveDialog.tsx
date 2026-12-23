import { useRef } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/Dialog";
import type { Offer } from "@/scene/blackjack/actions/actionSlots";
import { focusBar } from "@/scene/blackjack/barFocus";
import {
  canSendAtom,
  leaveQuestionAtom,
  sendIntentAtom,
} from "@/state/blackjackAtoms";

const DECLINED_OFFERS: Readonly<Record<Offer, string>> = {
  insurance: "You turn down insurance.",
  evenMoney: "You turn down even money.",
};

/** Asks before you leave a hand in play. `offer` is the one leaving would turn down. */
export function LeaveDialog({ offer }: { offer: Offer | null }) {
  const [isOpen, setOpen] = useAtom(leaveQuestionAtom);
  const sendIntent = useSetAtom(sendIntentAtom);
  const canSend = useAtomValue(canSendAtom);
  const openerRef = useRef<HTMLElement | null>(null);
  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      <DialogContent
        className="max-w-sm"
        onOpenAutoFocus={() => {
          openerRef.current = document.querySelector<HTMLElement>(":focus");
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const opener = openerRef.current;
          opener?.focus();
          if (opener === null || document.activeElement !== opener) {
            focusBar();
          }
        }}
      >
        <DialogTitle>Leave your hand?</DialogTitle>
        <DialogDescription>
          Your bet stays on the table, and any hand still to play stands.
          {offer !== null && ` ${DECLINED_OFFERS[offer]}`} Anything you win
          still comes to you.
        </DialogDescription>
        <div className="flex justify-end gap-2">
          <Button variant="neutral" onClick={() => setOpen(false)}>
            Stay
          </Button>
          <Button
            disabled={!canSend}
            onClick={() => {
              // The Leave button that opened this is about to go away.
              openerRef.current = null;
              setOpen(false);
              sendIntent({ type: "leave" });
            }}
          >
            Leave
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
