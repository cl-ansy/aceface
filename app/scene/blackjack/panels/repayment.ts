import { CENTS_PER_CREDIT } from "@aceface/engine/blackjack";
import { z } from "zod";

import { formatCredits } from "@/lib/currency";

/** The cents in what's typed to pay back, which can have commas as the amounts on screen do. */
export function repaymentCents(credits: string): number {
  return Number(credits.replaceAll(",", "")) * CENTS_PER_CREDIT;
}

/** What the field for paying back takes: whole credits, up to `maxCents`. */
export function repaymentSchema(maxCents: number) {
  return z.object({
    credits: z
      .string()
      .trim()
      .regex(/^[\d,]*\d$/, {
        message: "Enter a whole number of credits",
        abort: true,
      })
      .refine((text) => repaymentCents(text) >= CENTS_PER_CREDIT, {
        message: "Pay back at least 1 credit",
        abort: true,
      })
      .refine((text) => repaymentCents(text) <= maxCents, {
        message: `You can pay back up to ${formatCredits(maxCents)}`,
      }),
  });
}

export type RepaymentFields = z.infer<ReturnType<typeof repaymentSchema>>;
