import { useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import { AccountForm } from "@/account/AccountForm";
import {
  ACCOUNT_TITLE,
  Failure,
  failureOf,
  LinkButton,
} from "@/account/AccountParts";
import { LeaveSeat } from "@/account/LeaveSeat";
import { Button } from "@/components/ui/Button";
import {
  DialogDescription,
  DialogKeys,
  DialogTitle,
} from "@/components/ui/Dialog";
import { announceAccountChange } from "@/session/account";
import { changePassword } from "@/session/accountRequests";
import {
  accountAtom,
  checkAccountAtom,
  pickNameAtom,
  restartAsNewAccount,
  signOutAtom,
} from "@/state/accountAtoms";
import type { AccountAnswer, AccountFailure } from "@/state/accountAtoms";
import { isSeatInTheWayAtom } from "@/state/switching";

const NAME_SAVED_TITLE = "Your name is saved";

/** The saved account you're on, and the way out of it. */
export function SavedAccount({
  email,
  firstTitle,
  onForgot,
}: {
  email: string;
  /** Says what a link just did. */
  firstTitle: string;
  onForgot: () => void;
}) {
  const account = useAtomValue(accountAtom);
  const isSeatInTheWay = useAtomValue(isSeatInTheWayAtom);
  const signOut = useSetAtom(signOutAtom);
  const pickName = useSetAtom(pickNameAtom);
  const checkAccount = useSetAtom(checkAccountAtom);
  const [openForm, setOpenForm] = useState<
    "name" | "password" | "signOut" | null
  >(null);
  const [title, setTitle] = useState(firstTitle);
  const [leaving, setLeaving] = useState<AccountAnswer | "sent" | null>(null);
  const isNameUnread =
    title === NAME_SAVED_TITLE && account?.canPickName === true;

  function open(form: "name" | "password" | "signOut") {
    if (leaving !== "sent") {
      setLeaving(null);
    }
    setOpenForm(form);
  }

  async function leaveAccount() {
    if (leaving === "sent") {
      return;
    }
    setLeaving("sent");
    const answer = await signOut();
    if (answer === "done") {
      await restartAsNewAccount();
    }
    setLeaving(answer);
  }

  async function submitPassword(
    current: string,
    next: string,
  ): Promise<AccountFailure | null> {
    const answer = await changePassword(current, next);
    if (answer === "done") {
      setTitle("Your password is changed");
      setOpenForm(null);
    }
    return failureOf(answer);
  }

  async function submitName(next: string): Promise<AccountFailure | null> {
    const answer = await pickName(next);
    if (answer === "done") {
      announceAccountChange();
      await checkAccount();
      setTitle(NAME_SAVED_TITLE);
      setOpenForm(null);
    } else if (answer === "nameAlreadyPicked") {
      await checkAccount();
    }
    return failureOf(answer);
  }

  if (openForm === "name") {
    return (
      <>
        <DialogTitle>Pick a name</DialogTitle>
        <DialogDescription>
          Everyone at your table sees it. You can’t change it later.
        </DialogDescription>
        <AccountForm
          labels={{ name: "Name" }}
          button="Save name"
          busyButton="Saving…"
          onSubmit={(fields) => submitName(fields.name)}
        />
        <LinkButton onClick={() => setOpenForm(null)}>Back</LinkButton>
      </>
    );
  }
  if (openForm === "password") {
    return (
      <>
        <DialogTitle>Change your password</DialogTitle>
        <DialogDescription>
          This signs you out in every other browser.
        </DialogDescription>
        <AccountForm
          labels={{
            currentPassword: "Current password",
            newPassword: "New password",
          }}
          username={email}
          button="Change password"
          busyButton="Changing…"
          onSubmit={(fields) =>
            submitPassword(fields.currentPassword, fields.newPassword)
          }
        />
        <LinkButton onClick={onForgot}>Forgot your password?</LinkButton>
        <LinkButton onClick={() => setOpenForm(null)}>Back</LinkButton>
      </>
    );
  }
  if (openForm === "signOut") {
    return (
      <>
        <DialogTitle>Sign out</DialogTitle>
        <LeaveSeat
          text="Signing out will leave your seat."
          button="Leave seat and sign out"
          onFree={(isWanted) => {
            setOpenForm(null);
            if (isWanted) {
              void leaveAccount();
            }
          }}
        />
        <LinkButton onClick={() => setOpenForm(null)}>Back</LinkButton>
      </>
    );
  }
  return (
    <>
      <DialogTitle>{isNameUnread ? ACCOUNT_TITLE : title}</DialogTitle>
      <DialogDescription>
        You’re signed in as{" "}
        <strong className="text-text wrap-anywhere">{email}</strong>.
      </DialogDescription>
      {isNameUnread ? (
        <p role="alert" className="text-body-large mt-2">
          Your name is saved, but it didn’t load. Refresh the page to see it.
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4">
          <p className="text-body-large">
            You play as{" "}
            <strong className="text-text wrap-anywhere uppercase">
              {account?.name}
            </strong>
            .
          </p>
          {account?.canPickName === true && (
            <LinkButton onClick={() => open("name")}>Pick a name</LinkButton>
          )}
        </div>
      )}
      <Failure
        reason={
          leaving === null || leaving === "sent" ? null : failureOf(leaving)
        }
      />
      <DialogKeys className="max-bar:grid-cols-1">
        <Button variant="side" onClick={() => open("password")}>
          Change password
        </Button>
        <Button
          variant="side"
          onClick={() =>
            isSeatInTheWay ? open("signOut") : void leaveAccount()
          }
        >
          {leaving === "sent" ? "Signing out…" : "Sign out"}
        </Button>
      </DialogKeys>
    </>
  );
}
