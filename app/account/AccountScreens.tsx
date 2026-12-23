import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { AccountForm } from "@/account/AccountForm";
import { FAILURE_TEXT } from "@/account/accountText";
import { useTurnstile } from "@/account/useTurnstile";
import { Button } from "@/components/ui/Button";
import { DialogDescription, DialogTitle } from "@/components/ui/Dialog";
import { announceAccountChange } from "@/session/account";
import type { AccountLink } from "@/session/accountLink";
import {
  changePassword,
  confirmEmail,
  correctEmail,
  requestReset,
  saveAccount,
  sendConfirmation,
} from "@/session/accountRequests";
import type {
  AccountAnswer,
  AccountFailure,
  EmailAnswer,
} from "@/session/accountRequests";
import {
  accountAtom,
  accountDialogAtom,
  accountLinkAtom,
  checkAccountAtom,
  emailSavedAtom,
  resetPasswordAtom,
  restartAsNewAccount,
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

/** Gives a guest an email and a password, or signs in to an account that has them. */
export function GuestScreens({
  isSigningIn,
  withToken,
  onSwitch,
  onSaved,
  onForgot,
}: {
  isSigningIn: boolean;
  withToken: WithToken;
  onSwitch: (isSigningIn: boolean) => void;
  onSaved: (answer: EmailAnswer) => void;
  onForgot: () => void;
}) {
  const isGuest = useAtomValue(accountAtom) !== null;
  const isSeated = useAtomValue(youAtom) !== null;
  const emailSaved = useSetAtom(emailSavedAtom);
  const checkAccount = useSetAtom(checkAccountAtom);
  const signIn = useSetAtom(signInAtom);
  const [taken, setTaken] = useState<string | null>(null);

  async function save(
    email: string,
    password: string,
  ): Promise<AccountFailure | null> {
    const answer = await withToken((token) =>
      saveAccount(email, password, token),
    );
    if (answer === "done" || answer === "linkNotSent") {
      onSaved(answer);
      emailSaved(email);
      return null;
    }
    if (answer === "emailInUse") {
      setTaken(email);
      onSwitch(true);
    } else if (answer === "alreadySaved") {
      // By another tab, or a request whose answer was lost. This shows it.
      await checkAccount();
    }
    return answer;
  }

  async function submitSignIn(
    email: string,
    password: string,
  ): Promise<AccountFailure | null> {
    const answer = await withToken((token) => signIn(email, password, token));
    return failureOf(answer === "done" ? await restartAsNewAccount() : answer);
  }

  if (!isSigningIn) {
    return (
      <>
        <DialogTitle>Save your account</DialogTitle>
        <DialogDescription>
          Add an email and a password to keep your credits and play with them in
          any browser.
        </DialogDescription>
        <AccountForm
          key="save"
          labels={{ email: "Email", newPassword: "Password" }}
          button="Save account"
          busyButton="Saving…"
          onSubmit={({ email, newPassword }) => save(email, newPassword)}
        />
        <LinkButton onClick={() => onSwitch(true)}>
          Already have an account? Sign in
        </LinkButton>
      </>
    );
  }
  return (
    <>
      <DialogTitle>Sign in</DialogTitle>
      {isSeated ? (
        <DialogDescription>
          Leave your seat first. Then you can sign in to your other account.
        </DialogDescription>
      ) : (
        <>
          <DialogDescription>
            Use the email and password of your Gambaly account.
          </DialogDescription>
          <AccountForm
            key="signIn"
            labels={{ email: "Email", currentPassword: "Password" }}
            email={taken ?? ""}
            failure={taken === null ? null : "emailInUse"}
            button="Sign in"
            busyButton="Signing in…"
            onSubmit={({ email, currentPassword }) =>
              submitSignIn(email, currentPassword)
            }
          >
            {isGuest && <GuestWarning />}
          </AccountForm>
          <LinkButton onClick={onForgot}>Forgot your password?</LinkButton>
        </>
      )}
      {isGuest && (
        <LinkButton
          onClick={() => {
            setTaken(null);
            onSwitch(false);
          }}
        >
          Save this guest account instead
        </LinkButton>
      )}
    </>
  );
}

/** Asks for a link to set a new password. */
export function ForgotPassword({
  email,
  withToken,
  onBack,
}: {
  email: string;
  withToken: WithToken;
  onBack: () => void;
}) {
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function sendLink(to: string): Promise<AccountFailure | null> {
    const answer = await withToken((token) => requestReset(to, token));
    setSentTo(answer === "done" ? to : null);
    return failureOf(answer);
  }

  return (
    <>
      <DialogTitle>Reset your password</DialogTitle>
      <DialogDescription role="status">
        {sentTo === null ? (
          "We’ll email you a link to set a new one."
        ) : (
          <>
            We emailed{" "}
            <strong className="text-text wrap-anywhere">{sentTo}</strong>. Open
            the link in it within an hour. No link in it? The email says what to
            do.
          </>
        )}
      </DialogDescription>
      <AccountForm
        labels={{ email: "Email" }}
        email={email}
        button={sentTo === null ? "Email me a link" : "Send another link"}
        busyButton="Sending…"
        onSubmit={(fields) => sendLink(fields.email)}
      />
      <LinkButton onClick={onBack}>Back</LinkButton>
    </>
  );
}

/** Sets a new password, from a link in an email, and signs in with it. */
export function ResetPassword({
  link,
  onForgot,
}: {
  link: Extract<AccountLink, { kind: "reset" }>;
  onForgot: () => void;
}) {
  const isGuest = useAtomValue(accountAtom)?.email === null;
  const isSeated = useAtomValue(youAtom) !== null;
  const resetPassword = useSetAtom(resetPasswordAtom);

  async function reset(newPassword: string): Promise<AccountFailure | null> {
    const answer = await resetPassword(link.token, newPassword);
    return failureOf(answer === "done" ? await restartAsNewAccount() : answer);
  }

  return (
    <>
      <DialogTitle>Set a new password</DialogTitle>
      {isGuest && isSeated ? (
        <DialogDescription>
          Leave your seat first, then open Account from the menu. Setting a
          password signs you in to that account.
        </DialogDescription>
      ) : (
        <>
          <DialogDescription>
            This signs you in here, and signs you out everywhere else.
          </DialogDescription>
          <AccountForm
            labels={{ newPassword: "New password" }}
            username={link.email}
            button="Set password and sign in"
            busyButton="Signing in…"
            onSubmit={({ newPassword }) => reset(newPassword)}
          >
            {isGuest && <GuestWarning />}
          </AccountForm>
        </>
      )}
      <LinkButton onClick={onForgot}>Get a new link</LinkButton>
    </>
  );
}

/**
 * Confirms an email, from a link in it. It waits for a click, since a mail
 * scanner opens links too, and would confirm an account someone else saved
 * under the email.
 */
export function ConfirmEmail({
  token,
  onDone,
}: {
  token: string;
  onDone: () => void;
}) {
  const setDialogOpen = useSetAtom(accountDialogAtom);
  const [answer, setAnswer] = useState<AccountAnswer | "sent" | null>(null);

  async function confirm() {
    setAnswer("sent");
    const answered = await confirmEmail(token);
    if (answered === "done") {
      announceAccountChange();
    }
    setAnswer(answered);
  }

  if (answer === "done") {
    return (
      <>
        <DialogTitle>Your email is confirmed</DialogTitle>
        <DialogDescription role="status">
          If you forget your password, you can reset it with this email.
        </DialogDescription>
        <Button
          autoFocus
          onClick={() => {
            onDone();
            setDialogOpen(false);
          }}
        >
          Done
        </Button>
      </>
    );
  }
  return (
    <>
      <DialogTitle>Confirm your email</DialogTitle>
      <DialogDescription>
        Confirm it only if you saved a Gambaly account with this email.
      </DialogDescription>
      <Failure reason={answer === null || answer === "sent" ? null : answer} />
      <Button
        autoFocus
        disabled={answer === "sent"}
        onClick={() => void confirm()}
      >
        {answer === "sent" ? "Confirming…" : "Confirm email"}
      </Button>
      <LinkButton onClick={onDone}>Go to your account</LinkButton>
    </>
  );
}

/** An email that isn't confirmed yet, which can still be fixed. */
function Unconfirmed({
  isUnsent,
  withToken,
  onCorrect,
}: {
  isUnsent: boolean;
  withToken: WithToken;
  onCorrect: () => void;
}) {
  const checkAccount = useSetAtom(checkAccountAtom);
  const [resend, setResend] = useState<AccountAnswer | "sending" | null>(null);
  // The link can have been opened on another device, which can't tell this page.
  useEffect(() => void checkAccount(), [checkAccount]);

  async function sendAgain() {
    setResend("sending");
    const answer = await withToken(sendConfirmation);
    if (answer === "alreadyConfirmed") {
      await checkAccount();
    }
    setResend(answer);
  }

  return (
    <section
      aria-label="Confirm your email"
      className="rounded-panel border-panel flex flex-col gap-3 p-3 text-sm"
    >
      <p>
        {isUnsent && resend !== "done"
          ? "We couldn’t send the link to confirm your email. Try sending it again."
          : "Your email isn’t confirmed yet. Open the link we sent to it. You can play meanwhile."}
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button
          variant="neutral"
          size="sm"
          disabled={resend === "sending"}
          onClick={() => void sendAgain()}
        >
          {resend === "sending" ? "Sending…" : "Send again"}
        </Button>
        <Button variant="link" size="inline" onClick={onCorrect}>
          Wrong email?
        </Button>
        <span role="status" className="text-text-muted">
          {resend === "done" && "Sent. Use the newest email."}
        </span>
      </div>
      <Failure
        reason={
          resend === null || resend === "sending" ? null : failureOf(resend)
        }
      />
    </section>
  );
}

/** The saved account you're on, and the way out of it. */
export function SavedAccount({
  email,
  isConfirmed,
  saved,
  withToken,
  onForgot,
}: {
  email: string;
  isConfirmed: boolean;
  /** How saving the account just went, or null. */
  saved: EmailAnswer | null;
  withToken: WithToken;
  onForgot: () => void;
}) {
  const isSeated = useAtomValue(youAtom) !== null;
  const emailSaved = useSetAtom(emailSavedAtom);
  const checkAccount = useSetAtom(checkAccountAtom);
  const signOut = useSetAtom(signOutAtom);
  const [screen, setScreen] = useState<"main" | "email" | "password">("main");
  const [title, setTitle] = useState(
    saved === null ? "Your account" : "Your account is saved",
  );
  const [isUnsent, setUnsent] = useState(saved === "linkNotSent");
  const [leaving, setLeaving] = useState<AccountAnswer | "sent" | null>(null);

  async function leaveAccount() {
    setLeaving("sent");
    const answer = await signOut();
    if (answer === "done") {
      await restartAsNewAccount();
    }
    setLeaving(answer);
  }

  async function correct(
    next: string,
    password: string,
  ): Promise<AccountFailure | null> {
    const answer = await withToken((token) =>
      correctEmail(next, password, token),
    );
    if (answer === "done" || answer === "linkNotSent") {
      emailSaved(next);
      setUnsent(answer === "linkNotSent");
      setTitle("Your email is changed");
      setScreen("main");
      return null;
    }
    if (answer === "alreadyConfirmed") {
      await checkAccount();
      setScreen("main");
    }
    return answer;
  }

  async function submitPassword(
    current: string,
    next: string,
  ): Promise<AccountFailure | null> {
    const answer = await changePassword(current, next);
    if (answer === "done") {
      setTitle("Your password is changed");
      setScreen("main");
    }
    return failureOf(answer);
  }

  if (screen === "email") {
    return (
      <>
        <DialogTitle>Change your email</DialogTitle>
        <DialogDescription>
          We’ll send a new link to confirm it. Once it’s confirmed, you can’t
          change it.
        </DialogDescription>
        <AccountForm
          labels={{ email: "Email", currentPassword: "Your password" }}
          email={email}
          button="Change email"
          busyButton="Changing…"
          onSubmit={(fields) => correct(fields.email, fields.currentPassword)}
        />
        <LinkButton onClick={() => setScreen("main")}>Back</LinkButton>
      </>
    );
  }
  if (screen === "password") {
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
        <LinkButton onClick={() => setScreen("main")}>Back</LinkButton>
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
      {!isConfirmed && (
        <Unconfirmed
          isUnsent={isUnsent}
          withToken={withToken}
          onCorrect={() => setScreen("email")}
        />
      )}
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
        <Button variant="neutral" onClick={() => setScreen("password")}>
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
  const [isSigningIn, setSigningIn] = useState(account === null);
  const [isForgot, setForgot] = useState(false);
  const [saved, setSaved] = useState<EmailAnswer | null>(null);
  const { hostRef, withToken } = useTurnstile();
  const email = account?.email ?? null;

  function forgot() {
    setLink(null);
    setForgot(true);
  }

  function screen() {
    if (link?.kind === "confirm") {
      return <ConfirmEmail token={link.token} onDone={() => setLink(null)} />;
    }
    if (link?.kind === "reset") {
      return <ResetPassword link={link} onForgot={forgot} />;
    }
    if (isForgot) {
      return (
        <ForgotPassword
          email={email ?? ""}
          withToken={withToken}
          onBack={() => setForgot(false)}
        />
      );
    }
    if (account === null || email === null) {
      return (
        <GuestScreens
          isSigningIn={isSigningIn}
          withToken={withToken}
          onSwitch={setSigningIn}
          onSaved={setSaved}
          onForgot={forgot}
        />
      );
    }
    return (
      <SavedAccount
        email={email}
        isConfirmed={account.isEmailConfirmed}
        saved={saved}
        withToken={withToken}
        onForgot={forgot}
      />
    );
  }

  return (
    <>
      {screen()}
      {/* Out of the grid's flow, so it takes no gap. */}
      <div ref={hostRef} className="absolute" />
    </>
  );
}
