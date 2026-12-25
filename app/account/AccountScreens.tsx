import { useState } from "react";
import type { ReactNode } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { AccountForm } from "@/account/AccountForm";
import { FAILURE_TEXT } from "@/account/accountText";
import { useTurnstile } from "@/account/useTurnstile";
import { Button } from "@/components/ui/Button";
import {
  DialogDescription,
  DialogKeys,
  DialogTitle,
} from "@/components/ui/Dialog";
import { announceAccountChange } from "@/session/account";
import type { AccountLink } from "@/session/accountLink";
import { changePassword, requestLink } from "@/session/accountRequests";
import type { AccountAnswer, AccountFailure } from "@/session/accountRequests";
import {
  accountAtom,
  accountLinkAtom,
  checkAccountAtom,
  pickNameAtom,
  restartAsNewAccount,
  sentLinkAtom,
  setPasswordAtom,
  signInAtom,
  signOutAtom,
} from "@/state/accountAtoms";
import { debtCentsAtom, youAtom } from "@/state/blackjackAtoms";

import { durationText, LINK_SECONDS } from "../../apiContract.ts";
import type { LinkPurpose } from "../../apiContract.ts";

const ACCOUNT_TITLE = "Your account";
const NAME_SAVED_TITLE = "Your name is saved";
const CLEARS_DEBT_INTRO =
  "Saving clears your debt. We’ll email you a link to choose a password.";

type WithToken = ReturnType<typeof useTurnstile>["withToken"];

function failureOf(answer: AccountAnswer): AccountFailure | null {
  return answer === "done" ? null : answer;
}

function Failure({ reason }: { reason: AccountFailure | null }) {
  return (
    reason !== null && (
      <p role="alert" className="text-error mt-2">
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
    <Button variant="link" size="link" className="self-start" onClick={onClick}>
      {children}
    </Button>
  );
}

/** What signing in does to the guest you are now. */
function GuestWarning() {
  return (
    <p className="text-text self-center">
      You’ll lose the credits you have here as a guest for good.
    </p>
  );
}

const ASK_TEXT: Readonly<
  Record<LinkPurpose, { title: string; intro: string }>
> = {
  save: {
    title: "Save your account",
    intro: "We’ll email you a link to choose a password.",
  },
  reset: {
    title: "Reset your password",
    intro: "We’ll email you a link to set a new one.",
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
  const hasDebt = Boolean(useAtomValue(debtCentsAtom));
  const { title, intro } = ASK_TEXT[purpose];

  async function send(to: string): Promise<AccountAnswer> {
    const answer = await withToken((token) => requestLink(purpose, to, token));
    if (answer === "alreadySaved") {
      // By another tab. This shows it.
      await checkAccount();
    }
    return answer;
  }

  if (sentLink?.purpose !== purpose) {
    return (
      <>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {purpose === "save" && hasDebt ? CLEARS_DEBT_INTRO : intro}
        </DialogDescription>
        <AccountForm
          labels={{ email: "Email" }}
          email={email}
          button="Email me a link"
          busyButton="Sending…"
          onSubmit={async (fields) => {
            const answer = await send(fields.email);
            if (answer === "done") {
              setSentLink({ purpose, email: fields.email });
            }
            return failureOf(answer);
          }}
        />
        {children}
      </>
    );
  }
  return (
    <>
      <DialogTitle>Check your email</DialogTitle>
      <DialogDescription role="status">
        {purpose === "reset" && "You asked to reset your password. "}
        We emailed{" "}
        <strong className="text-text wrap-anywhere">{sentLink.email}</strong>.
        The link works for {durationText(LINK_SECONDS)}.
      </DialogDescription>
      <Failure
        reason={
          resend === null || resend === "sending" ? null : failureOf(resend)
        }
      />
      <div className="mt-4 flex items-center gap-4">
        <Button
          autoFocus
          variant="side"
          size="side"
          onClick={() => {
            if (resend === "sending") {
              return;
            }
            setResend("sending");
            void send(sentLink.email).then(setResend);
          }}
        >
          {resend === "sending" ? "Sending…" : "Send again"}
        </Button>
        <span role="status" className="text-text-muted">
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
        <DialogDescription>Leave your seat to sign in.</DialogDescription>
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
      return "This saves your guest account and signs you out everywhere else.";
    }
    return hasDebt
      ? "This saves your account and clears your debt."
      : "This saves your account and your credits.";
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
              ? "Save account"
              : "Set password and sign in"
          }
          busyButton="Saving…"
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
  const account = useAtomValue(accountAtom);
  const isSeated = useAtomValue(youAtom) !== null;
  const signOut = useSetAtom(signOutAtom);
  const pickName = useSetAtom(pickNameAtom);
  const checkAccount = useSetAtom(checkAccountAtom);
  const [openForm, setOpenForm] = useState<"name" | "password" | null>(null);
  const [title, setTitle] = useState(firstTitle);
  const [leaving, setLeaving] = useState<AccountAnswer | "sent" | null>(null);
  const isNameUnread =
    title === NAME_SAVED_TITLE && account?.canPickName === true;

  function open(form: "name" | "password") {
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
      {isSeated && (
        <p className="text-text-muted">Leave your seat before you sign out.</p>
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
          disabled={isSeated}
          onClick={() => void leaveAccount()}
        >
          {leaving === "sent" ? "Signing out…" : "Sign out"}
        </Button>
      </DialogKeys>
    </>
  );
}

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
            Your account is saved, but it didn’t load. Refresh the page to see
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
              Save this guest account instead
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
      {/* Out of the sheet's flow, so it takes no room. */}
      <div ref={hostRef} className="absolute" />
    </>
  );
}
