import type { ReactNode } from "react";

import { FAILURE_TEXT } from "@/account/accountText";
import { Button } from "@/components/ui/Button";
import type { AccountAnswer, AccountFailure } from "@/state/accountAtoms";

export const ACCOUNT_TITLE = "Your account";

export function failureOf(answer: AccountAnswer): AccountFailure | null {
  return answer === "done" ? null : answer;
}

export function Failure({ reason }: { reason: AccountFailure | null }) {
  return (
    reason !== null && (
      <p role="alert" className="text-error mt-2">
        {FAILURE_TEXT[reason]}
      </p>
    )
  );
}

export function LinkButton({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <Button variant="link" size="link" className="self-start" onClick={onClick}>
      {children}
    </Button>
  );
}

/** What signing in does to the guest you are now. */
export function GuestWarning() {
  return (
    <p className="text-text self-center">
      You’ll lose the credits you have here as a guest for good.
    </p>
  );
}
