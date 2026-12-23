import { useState } from "react";
import type { ReactNode } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { AccountForm } from "@/account/AccountForm";
import { FAILURE_TEXT } from "@/account/accountText";
import { useTurnstile } from "@/account/useTurnstile";
import { Button } from "@/components/ui/Button";
import { DialogDescription, DialogTitle } from "@/components/ui/Dialog";
import { announceAccountChange } from "@/session/account";
import type { AccountLink, LinkPurpose } from "@/session/accountLink";
import { changePassword, requestLink } from "@/session/accountRequests";
import type { AccountAnswer, AccountFailure } from "@/session/accountRequests";
import {
  accountAtom,
  accountLinkAtom,
  checkAccountAtom,
  restartAsNewAccount,
  sentLinkAtom,
  setPasswordAtom,
  signInAtom,
  signOutAtom,
} from "@/state/accountAtoms";
import { youAtom } from "@/state/blackjackAtoms";

type WithToken = ReturnType<typeof useTurnstile>["withToken"];

function failureOf(answer: AccountAnswer): AccountFailure | null {
  return answer === "done" ? null : answer;
}

function Failure({ reason }: { reason: AccountFailure | null }) {
  return (
    reason !== null && (
      <p
        role="alert"
        className="rounded-control bg-negative text-negative-text px-2 py-1
          text-sm"
      >
        {FAILURE_TEXT[reason]}
      </p>
    )
  );
}

function LinkButton({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <Button
      variant="link"
      size="inline"
      className="justify-self-start"
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

/** What signing in does to the guest you are now. */
function GuestWarning() {
  return (
    <p className="text-text text-sm font-semibold">
      The credits you have here as a guest won’t come with you, and you can’t
      get them back.
    </p>
  );
}

const ASK_TEXT: Readonly<
  Record<LinkPurpose, { title: string; intro: string; sent: string }>
> = {
  save: {
    title: "Save your account",
    intro:
      "Add your email to keep your credits and play with them in any browser. We’ll send you a link to choose a password.",
    sent: "You’re still a guest until you do.",
  },
  reset: {
    title: "Reset your password",
    intro: "We’ll email you a link to set a new one.",
    sent: "Your old password works until you do.",
  },
};

/** Asks for a link to set a password, then says which inbox to check. */
function AskForLink({
  purpose,
  email,
  withToken,
  children,
}: {
  purpose: LinkPurpose;
  email: string;
  withToken: WithToken;
  children: ReactNode;
}) {
  const [sentLink, setSentLink] = useAtom(sentLinkAtom);
  const checkAccount = useSetAtom(checkAccountAtom);
  const [resend, setResend] = useState<AccountAnswer | "sending" | null>(null);
  const { title, intro, sent } = ASK_TEXT[purpose];

  async function send(to: string): Promise<AccountAnswer> {
    const answer = await withToken((token) => requestLink(purpose, to, token));
    if (answer === "done") {
      setSentLink({ purpose, email: to });
    } else if (answer === "alreadySaved") {
      // By another tab. This shows it.
      await checkAccount();
    }
    return answer;
  }

  if (sentLink?.purpose !== purpose) {
    return (
      <>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{intro}</DialogDescription>
        <AccountForm
          labels={{ email: "Email" }}
          email={email}
          button="Email me a link"
          busyButton="Sending…"
          onSubmit={async (fields) => failureOf(await send(fields.email))}
        />
        {children}
      </>
    );
  }
  return (
    <>
      <DialogTitle>Check your email</DialogTitle>
      <DialogDescription role="status">
        We emailed{" "}
        <strong className="text-text wrap-anywhere">{sentLink.email}</strong>.
        Open the link in it within an hour to choose a password. {sent} No link
        in it? The email says why.
      </DialogDescription>
      <Failure
        reason={
          resend === null || resend === "sending" ? null : failureOf(resend)
        }
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button
          autoFocus
          variant="neutral"
          disabled={resend === "sending"}
          onClick={() => {
            setResend("sending");
            void send(sentLink.email).then(setResend);
          }}
        >
          {resend === "sending" ? "Sending…" : "Send again"}
        </Button>
        <span role="status" className="text-text-muted text-sm">
          {resend === "done" && "Sent."}
        </span>
      </div>
      <LinkButton onClick={() => setSentLink(null)}>
        Use a different email
      </LinkButton>
      {children}
    </>
  );
}

function SignIn({
  withToken,
  onForgot,
}: {
  withToken: WithToken;
  onForgot: () => void;
}) {
  const isGuest = useAtomValue(accountAtom) !== null;
  const isSeated = useAtomValue(youAtom) !== null;
  const signIn = useSetAtom(signInAtom);

  async function submit(
    email: string,
    password: string,
  ): Promise<AccountFailure | null> {
    const answer = await withToken((token) => signIn(email, password, token));
    return failureOf(answer === "done" ? await restartAsNewAccount() : answer);
  }

  if (isSeated) {
    return (
      <>
        <DialogTitle>Sign in</DialogTitle>
        <DialogDescription>
          Leave your seat first. Then you can sign in to your other account.
        </DialogDescription>
      </>
    );
  }
  return (
    <>
      <DialogTitle>Sign in</DialogTitle>
      <DialogDescription>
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

/** Sets the password an email's link is for, which saves a guest or replaces a forgotten one. */
function SetPassword({
  link,
  onDone,
  onLeave,
}: {
  link: AccountLink;
  onDone: () => void;
  onLeave: () => void;
}) {
  const account = useAtomValue(accountAtom);
  const isSeated = useAtomValue(youAtom) !== null;
  const setPassword = useSetAtom(setPasswordAtom);
  const checkAccount = useSetAtom(checkAccountAtom);
  const isMine = account?.id === link.playerId;
  const isOtherGuest = account?.email === null && !isMine;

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
    if (isOtherGuest && isSeated) {
      return "Leave your seat first, then open Account from the menu. Setting a password signs you in to another account.";
    }
    if (link.purpose === "reset") {
      return "This signs you in here, and signs you out everywhere else.";
    }
    return isMine
      ? "This saves your account, with the credits you have."
      : "This saves the guest account you asked from in another browser. It signs you in here, and signs you out there.";
  }

  return (
    <>
      <DialogTitle>
        {link.purpose === "save" ? "Choose a password" : "Set a new password"}
      </DialogTitle>
      <DialogDescription>{description()}</DialogDescription>
      {!(isOtherGuest && isSeated) && (
        <AccountForm
          labels={{ newPassword: "New password" }}
          username={link.email}
          button={
            link.purpose === "save"
              ? "Save account"
              : "Set password and sign in"
          }
          busyButton="Saving…"
          onSubmit={({ newPassword }) => submit(newPassword)}
        >
          {isOtherGuest && <GuestWarning />}
        </AccountForm>
      )}
      <LinkButton onClick={onLeave}>
        {link.purpose === "save" ? "Not now" : "Get a new link"}
      </LinkButton>
    </>
  );
}

/** The saved account you're on, and the way out of it. */
function SavedAccount({
  email,
  firstTitle,
  onForgot,
}: {
  email: string;
  /** Says what a link just did. */
  firstTitle: string;
  onForgot: () => void;
}) {
  const isSeated = useAtomValue(youAtom) !== null;
  const signOut = useSetAtom(signOutAtom);
  const [isChanging, setChanging] = useState(false);
  const [title, setTitle] = useState(firstTitle);
  const [leaving, setLeaving] = useState<AccountAnswer | "sent" | null>(null);

  async function leaveAccount() {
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
      setChanging(false);
    }
    return failureOf(answer);
  }

  if (isChanging) {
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
        <LinkButton onClick={() => setChanging(false)}>Back</LinkButton>
      </>
    );
  }
  return (
    <>
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>
        You’re signed in as{" "}
        <strong className="text-text wrap-anywhere">{email}</strong>. Sign in
        with it in any browser to play with the same credits.
      </DialogDescription>
      {isSeated && (
        <p className="text-text-muted text-sm">
          Leave your seat before you sign out.
        </p>
      )}
      <Failure
        reason={
          leaving === null || leaving === "sent" ? null : failureOf(leaving)
        }
      />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="neutral" onClick={() => setChanging(true)}>
          Change password
        </Button>
        <Button
          variant="neutral"
          disabled={isSeated || leaving === "sent"}
          onClick={() => void leaveAccount()}
        >
          Sign out
        </Button>
      </div>
    </>
  );
}

export default function AccountScreens() {
  const account = useAtomValue(accountAtom);
  const [link, setLink] = useAtom(accountLinkAtom);
  const setSentLink = useSetAtom(sentLinkAtom);
  // Kept when a guest turns up in another tab, or their warning would go unseen.
  const guestScreen = account === null ? "signIn" : "save";
  const [screen, setScreen] = useState<"save" | "signIn" | "reset">(
    guestScreen,
  );
  const [savedTitle, setSavedTitle] = useState("Your account");
  const { hostRef, withToken } = useTurnstile();
  const email = account?.email ?? null;

  function content() {
    if (link !== null) {
      return (
        <SetPassword
          link={link}
          onDone={() => {
            setSavedTitle(
              link.purpose === "save"
                ? "Your account is saved"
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
          key="reset"
          purpose="reset"
          email={email ?? ""}
          withToken={withToken}
        >
          <LinkButton onClick={() => setScreen("signIn")}>Back</LinkButton>
        </AskForLink>
      );
    }
    if (email !== null) {
      return (
        <SavedAccount
          email={email}
          firstTitle={savedTitle}
          onForgot={() => setScreen("reset")}
        />
      );
    }
    if (screen === "signIn") {
      return (
        <>
          <SignIn withToken={withToken} onForgot={() => setScreen("reset")} />
          {account !== null && (
            <LinkButton onClick={() => setScreen("save")}>
              Save this guest account instead
            </LinkButton>
          )}
        </>
      );
    }
    return (
      <AskForLink key="save" purpose="save" email="" withToken={withToken}>
        <LinkButton onClick={() => setScreen("signIn")}>
          Already have an account? Sign in
        </LinkButton>
      </AskForLink>
    );
  }

  return (
    <>
      {content()}
      {/* Out of the grid's flow, so it takes no gap. */}
      <div ref={hostRef} className="absolute" />
    </>
  );
}
