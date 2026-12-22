import { useEffect, useRef } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useForm } from "react-hook-form";
import { LuChevronRight } from "react-icons/lu";

import { CENTS_PER_CREDIT } from "@aceface/engine/blackjack";

import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/Dialog";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/Form";
import { Input } from "@/components/ui/Input";
import { formatAmount, formatCredits } from "@/lib/currency";
import { focusBar } from "@/scene/blackjack/barFocus";
import { repaymentCents, repaymentSchema } from "@/scene/blackjack/repayment";
import type { RepaymentFields } from "@/scene/blackjack/repayment";
import {
  canSendAtom,
  debtCentsAtom,
  debtDialogAtom,
  isWalletKnownAtom,
  payDebtAtom,
  repayableCentsAtom,
  repaymentAtom,
  youAtom,
} from "@/state/blackjackAtoms";
import type { Repayment } from "@/state/blackjackAtoms";

/** How you pay back what you owe, or why you can't now. */
export function debtText({
  debtCents,
  repayableCents,
  isSeated,
  isWalletKnown,
}: {
  debtCents: number;
  repayableCents: number;
  isSeated: boolean;
  isWalletKnown: boolean;
}): string {
  const owed = `You owe ${formatCredits(debtCents)}.`;
  if (isSeated) {
    return `${owed} All your credits are at the table with you, so leave your seat to pay any of it back.`;
  }
  if (!isWalletKnown) {
    return `${owed} Your credits are on their way back from the table. You can pay once they’re in your wallet.`;
  }
  return repayableCents === 0
    ? `${owed} You have nothing in your wallet to pay it back with yet.`
    : `${owed} Winnings never go to it on their own, so pay back what you like, when you like.`;
}

/** What came of the last try, or nothing while there's no telling. */
function outcomeText(status: Repayment["status"] | undefined): string | null {
  switch (status) {
    case "unanswered":
      return "No answer yet. Try again.";
    case "refused":
      return "That didn’t go through. Check what you owe and try again.";
    case "sent":
    case undefined:
      return null;
  }
}

/** The amount stays as it was asked for until there's an answer, since it may have been paid. */
export function RepaymentForm({ repayableCents }: { repayableCents: number }) {
  const canSend = useAtomValue(canSendAtom);
  const repayment = useAtomValue(repaymentAtom);
  const payDebt = useSetAtom(payDebtAtom);
  const status = repayment?.status;
  const pending = status === "refused" ? null : repayment;
  const shownCents = pending?.amountCents ?? repayableCents;
  const form = useForm<RepaymentFields>({
    resolver: zodResolver(repaymentSchema(repayableCents)),
    defaultValues: { credits: String(shownCents / CENTS_PER_CREDIT) },
  });
  const { setFocus } = form;
  useEffect(() => {
    if (status === "unanswered" || status === "refused") {
      setFocus("credits");
    }
  }, [status, setFocus]);

  return (
    <Form {...form}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          if (pending !== null) {
            // The same again, whatever the wallet holds by now.
            event.preventDefault();
            payDebt(pending.amountCents);
            return;
          }
          void form.handleSubmit(({ credits }) => {
            payDebt(repaymentCents(credits));
          })(event);
        }}
      >
        <FormField
          control={form.control}
          name="credits"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Credits to pay back</FormLabel>
              <FormControl>
                <Input
                  inputMode="numeric"
                  autoComplete="off"
                  className="read-only:text-text-muted"
                  readOnly={pending !== null}
                  {...field}
                />
              </FormControl>
              <FormDescription>
                Up to {formatAmount(repayableCents)}.
              </FormDescription>
              <FormMessage role="alert">{outcomeText(status)}</FormMessage>
            </FormItem>
          )}
        />
        <Button type="submit" className="self-end" disabled={!canSend}>
          {status === "unanswered" ? "Try again" : "Pay back"}
        </Button>
      </form>
    </Form>
  );
}

/** What you owe in markers, shown once you owe anything, and the dialog it opens to pay it back. */
export function DebtDialog() {
  const debtCents = useAtomValue(debtCentsAtom) ?? 0;
  const repayableCents = useAtomValue(repayableCentsAtom);
  const isSeated = useAtomValue(youAtom) !== null;
  const isWalletKnown = useAtomValue(isWalletKnownAtom);
  const [isOpen, setOpen] = useAtom(debtDialogAtom);
  const debtRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      {debtCents > 0 && (
        <Button
          ref={debtRef}
          variant="neutral"
          className="gap-1 px-2 py-0"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <span className="flex flex-col items-start leading-tight">
            <span className="text-text-muted text-xs font-normal">Debt</span>
            <span>{formatAmount(debtCents)}</span>
          </span>
          <LuChevronRight aria-hidden className="text-text-muted size-4" />
        </Button>
      )}
      <Dialog open={isOpen} onOpenChange={setOpen}>
        <DialogContent
          className="max-w-sm"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            // Gone once you've paid it all back.
            if (debtRef.current === null) {
              focusBar();
            } else {
              debtRef.current.focus();
            }
          }}
        >
          <DialogTitle>Your debt</DialogTitle>
          <DialogDescription>
            {debtText({ debtCents, repayableCents, isSeated, isWalletKnown })}
          </DialogDescription>
          {repayableCents > 0 && (
            <RepaymentForm repayableCents={repayableCents} />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
