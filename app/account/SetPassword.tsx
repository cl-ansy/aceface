import { useAtomValue, useSetAtom } from "jotai";

import { AccountForm } from "@/account/AccountForm";
import { GuestWarning, LinkButton } from "@/account/AccountParts";
import { DialogDescription, DialogTitle } from "@/components/ui/Dialog";
import { announceAccountChange } from "@/session/account";
import type { AccountLink } from "@/session/accountLink";
import {
  accountAtom,
  checkAccountAtom,
  restartAsNewAccount,
  setPasswordAtom,
} from "@/state/accountAtoms";
import type { AccountFailure } from "@/state/accountAtoms";
import { heldSeatAtom } from "@/state/game";
import { debtCentsAtom } from "@/state/wallet";

/** Sets the password an email's link is for, which saves a guest or replaces a forgotten one. */
export function SetPassword({
  link,
  onDone,
  onLeave,
}: {
  link: AccountLink;
  onDone: () => void;
  onLeave: () => void;
}) {
  const account = useAtomValue(accountAtom);
  const isSeated = useAtomValue(heldSeatAtom) !== null;
  const setPassword = useSetAtom(setPasswordAtom);
  const checkAccount = useSetAtom(checkAccountAtom);
  const hasDebt = Boolean(useAtomValue(debtCentsAtom));
  const isMine = account?.id === link.playerId;
  const isOtherGuest = account?.email === null && !isMine;
  const mustLeaveSeat = isOtherGuest && isSeated;

  async function submit(newPassword: string): Promise<AccountFailure | null> {
    const answer = await setPassword(link, newPassword);
    if (answer !== "done") {
      return answer;
    }
    if (!isMine) {
      return restartAsNewAccount();
    }
    announceAccountChange();
    await checkAccount();
    onDone();
    return null;
  }

  function description(): string {
    if (mustLeaveSeat) {
      return "Leave your seat first, then open Account again.";
    }
    if (link.purpose === "reset") {
      return "This signs you out everywhere else.";
    }
    if (!isMine) {
      return "This creates an account with your guest credits and signs you out everywhere else.";
    }
    return hasDebt
      ? "This creates your account, keeps your credits and clears your debt."
      : "This creates your account and keeps your credits.";
  }

  return (
    <>
      <DialogTitle>
        {link.purpose === "save" ? "Choose a password" : "Set a new password"}
      </DialogTitle>
      <DialogDescription>{description()}</DialogDescription>
      {!mustLeaveSeat && (
        <AccountForm
          labels={{ newPassword: "New password" }}
          username={link.email}
          button={
            link.purpose === "save"
              ? "Create account"
              : "Set password and sign in"
          }
          busyButton={link.purpose === "save" ? "Creating…" : "Saving…"}
          onSubmit={({ newPassword }) => submit(newPassword)}
        >
          {isOtherGuest && <GuestWarning />}
        </AccountForm>
      )}
      {!(mustLeaveSeat && link.purpose === "reset") && (
        <LinkButton onClick={onLeave}>
          {link.purpose === "save" ? "Not now" : "Get a new link"}
        </LinkButton>
      )}
    </>
  );
}
