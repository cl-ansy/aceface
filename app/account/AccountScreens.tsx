import { useState } from "react";
import { useAtom, useAtomValue } from "jotai";

import { ACCOUNT_TITLE, LinkButton } from "@/account/AccountParts";
import { AskForLink } from "@/account/AskForLink";
import { SavedAccount } from "@/account/SavedAccount";
import { SetPassword } from "@/account/SetPassword";
import { SignIn } from "@/account/SignIn";
import { useTurnstile } from "@/account/useTurnstile";
import { DialogDescription, DialogTitle } from "@/components/ui/Dialog";
import {
  accountAtom,
  accountLinkAtom,
  sentLinkAtom,
} from "@/state/accountAtoms";

import type { LinkPurpose } from "../../apiContract.ts";

export default function AccountScreens() {
  const account = useAtomValue(accountAtom);
  const [link, setLink] = useAtom(accountLinkAtom);
  const [sentLink, setSentLink] = useAtom(sentLinkAtom);
  const email = account?.email ?? null;
  // Kept when a guest turns up in another tab, or their warning would go unseen.
  const guestScreen = account === null ? "signIn" : "save";
  const [screen, setScreen] = useState<"save" | "signIn" | "reset">(
    email === null && sentLink?.purpose === "reset" ? "reset" : guestScreen,
  );
  const [savedTitle, setSavedTitle] = useState<string | null>(null);
  const { hostRef, withToken } = useTurnstile();

  function askKey(purpose: LinkPurpose): string {
    return `${purpose} ${sentLink?.purpose === purpose ? sentLink.email : ""}`;
  }

  function content() {
    if (link !== null) {
      return (
        <SetPassword
          link={link}
          onDone={() => {
            setSavedTitle(
              link.purpose === "save"
                ? "Your account is created"
                : "Your password is changed",
            );
            setScreen("save");
            setSentLink(null);
            setLink(null);
          }}
          onLeave={() => {
            setScreen(link.purpose === "reset" ? "reset" : guestScreen);
            setLink(null);
          }}
        />
      );
    }
    if (screen === "reset") {
      return (
        <AskForLink
          key={askKey("reset")}
          purpose="reset"
          email={email ?? ""}
          withToken={withToken}
        >
          <LinkButton
            onClick={() => {
              if (sentLink?.purpose === "reset") {
                setSentLink(null);
              }
              setScreen("signIn");
            }}
          >
            Back
          </LinkButton>
        </AskForLink>
      );
    }
    if (email !== null) {
      return (
        <SavedAccount
          email={email}
          firstTitle={savedTitle ?? ACCOUNT_TITLE}
          onForgot={() => setScreen("reset")}
        />
      );
    }
    if (savedTitle !== null) {
      return (
        <>
          <DialogTitle>{ACCOUNT_TITLE}</DialogTitle>
          <DialogDescription role="alert">
            Your account is created, but it didn’t load. Refresh the page to see
            it.
          </DialogDescription>
        </>
      );
    }
    if (screen === "signIn") {
      return (
        <>
          <SignIn withToken={withToken} onForgot={() => setScreen("reset")} />
          {account !== null && (
            <LinkButton onClick={() => setScreen("save")}>
              Create an account with these credits instead
            </LinkButton>
          )}
        </>
      );
    }
    return (
      <AskForLink
        key={askKey("save")}
        purpose="save"
        email=""
        withToken={withToken}
      >
        <LinkButton onClick={() => setScreen("signIn")}>
          Already have an account? Sign in
        </LinkButton>
      </AskForLink>
    );
  }

  return (
    <>
      {content()}
      {account !== null && (
        <p className="text-text-muted mt-4">
          Player ID{" "}
          <span className="wrap-anywhere select-all">{account.id}</span>
        </p>
      )}
      {/* Out of the sheet's flow, so it takes no room. */}
      <div ref={hostRef} className="absolute" />
    </>
  );
}
