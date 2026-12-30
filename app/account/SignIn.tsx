import { useAtomValue, useSetAtom } from "jotai";

import { AccountForm } from "@/account/AccountForm";
import { failureOf, GuestWarning, LinkButton } from "@/account/AccountParts";
import { LeaveSeat } from "@/account/LeaveSeat";
import type { WithToken } from "@/account/useTurnstile";
import { DialogDescription, DialogTitle } from "@/components/ui/Dialog";
import {
  accountAtom,
  restartAsNewAccount,
  signInAtom,
} from "@/state/accountAtoms";
import type { AccountFailure } from "@/state/accountAtoms";
import { isSeatInTheWayAtom } from "@/state/switching";

export function SignIn({
  withToken,
  onForgot,
}: {
  withToken: WithToken;
  onForgot: () => void;
}) {
  const isGuest = useAtomValue(accountAtom) !== null;
  const isSeatInTheWay = useAtomValue(isSeatInTheWayAtom);
  const signIn = useSetAtom(signInAtom);

  async function submit(
    email: string,
    password: string,
  ): Promise<AccountFailure | null> {
    const answer = await withToken((token) => signIn(email, password, token));
    return failureOf(answer === "done" ? await restartAsNewAccount() : answer);
  }

  if (isSeatInTheWay) {
    return (
      <>
        <DialogTitle>Sign in</DialogTitle>
        <LeaveSeat
          text="Signing in will leave your seat."
          button="Leave seat and continue"
        >
          {isGuest && <GuestWarning />}
        </LeaveSeat>
      </>
    );
  }
  return (
    <>
      <DialogTitle>Sign in</DialogTitle>
      <DialogDescription className="sr-only">
        Use the email and password of your Gambaly account.
      </DialogDescription>
      <AccountForm
        labels={{ email: "Email", currentPassword: "Password" }}
        button="Sign in"
        busyButton="Signing in…"
        onSubmit={({ email, currentPassword }) =>
          submit(email, currentPassword)
        }
      >
        {isGuest && <GuestWarning />}
      </AccountForm>
      <LinkButton onClick={onForgot}>Forgot your password?</LinkButton>
    </>
  );
}
