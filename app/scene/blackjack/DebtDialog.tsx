import { useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAtomValue, useSetAtom } from "jotai";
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
import type { Repayment } from "@/scene/blackjack/repayment";
import {
  canSendAtom,
  debtCentsAtom,
  repayableCentsAtom,
  requestWalletAtom,
  youAtom,
} from "@/state/blackjackAtoms";

/** How you pay back what you owe, or why you can't now. */
export function debtText(
  debtCents: number,
  repayableCents: number,
  isSeated: boolean,
): string {
  const owed = `You owe ${formatCredits(debtCents)}.`;
  if (isSeated) {
    return `${owed} All your credits are at the table with you, so leave your seat to pay any of it back.`;
  }
  return repayableCents === 0
    ? `${owed} You have nothing in your wallet to pay it back with yet.`
    : `${owed} Winnings never go to it on their own, so pay back what you like, when you like.`;
}

function RepaymentForm({
  repayableCents,
  onPaid,
}: {
  repayableCents: number;
  onPaid: () => void;
}) {
  const canSend = useAtomValue(canSendAtom);
  const requestWallet = useSetAtom(requestWalletAtom);
  const form = useForm<Repayment>({
    resolver: zodResolver(repaymentSchema(repayableCents)),
    defaultValues: { credits: String(repayableCents / CENTS_PER_CREDIT) },
  });

  async function pay({ credits }: Repayment) {
    const amountCents = repaymentCents(credits);
    if (await requestWallet({ kind: "repay", amountCents })) {
      onPaid();
      return;
    }
    form.setError(
      "credits",
      { message: "That didn’t go through. Check what you owe and try again." },
      { shouldFocus: true },
    );
  }

  return (
    <Form {...form}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => void form.handleSubmit(pay)(event)}
      >
        <FormField
          control={form.control}
          name="credits"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Credits to pay back</FormLabel>
              <FormControl>
                <Input inputMode="numeric" autoComplete="off" {...field} />
              </FormControl>
              <FormDescription>
                Up to {formatAmount(repayableCents)}.
              </FormDescription>
              <FormMessage role="alert" />
            </FormItem>
          )}
        />
        <Button type="submit" className="self-end" disabled={!canSend}>
          Pay back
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
  const [isOpen, setOpen] = useState(false);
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
            {debtText(debtCents, repayableCents, isSeated)}
          </DialogDescription>
          {repayableCents > 0 && (
            <RepaymentForm
              repayableCents={repayableCents}
              onPaid={() => setOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
