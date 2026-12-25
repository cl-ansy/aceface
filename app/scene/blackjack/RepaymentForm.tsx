import { useEffect } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAtomValue, useSetAtom } from "jotai";
import { useForm } from "react-hook-form";

import { CENTS_PER_CREDIT } from "@aceface/engine/blackjack";

import { Button } from "@/components/ui/Button";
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
import { formatAmount } from "@/lib/currency";
import { SESSION_ENDED_TEXT } from "@/lib/failureText";
import { repaymentCents, repaymentSchema } from "@/scene/blackjack/repayment";
import type { RepaymentFields } from "@/scene/blackjack/repayment";
import {
  canSendAtom,
  payDebtAtom,
  repaymentAtom,
} from "@/state/blackjackAtoms";
import type { Repayment } from "@/state/blackjackAtoms";

/** What came of the last try, or nothing while there's no telling. */
function outcomeText(status: Repayment["status"] | undefined): string | null {
  switch (status) {
    case "unanswered":
      return "No answer yet. Try again.";
    case "sessionEnded":
      return SESSION_ENDED_TEXT;
    case "refused":
      return "That didn’t go through. Check what you owe and try again.";
    case "sent":
    case undefined:
      return null;
  }
}

/** The amount stays as it was asked for until there's an answer, since it may have been paid. */
export default function RepaymentForm({
  repayableCents,
}: {
  repayableCents: number;
}) {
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
    if (
      status === "unanswered" ||
      status === "sessionEnded" ||
      status === "refused"
    ) {
      setFocus("credits");
    }
  }, [status, setFocus]);

  return (
    <Form {...form}>
      <form
        className="bar:grid-cols-2 mt-2 grid gap-x-2 gap-y-4"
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
                  autoFocus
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
        {/* Level with the field, under its label. */}
        <Button type="submit" className="bar:mt-6" disabled={!canSend}>
          {status === "unanswered" ? "Try again" : "Pay back"}
        </Button>
      </form>
    </Form>
  );
}
