import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAtomValue, useSetAtom } from "jotai";
import { useForm } from "react-hook-form";

import {
  codeFieldsSchema,
  emailFieldsSchema,
  FAILURE_TEXT,
} from "@/account/accountText";
import { useTurnstile } from "@/account/useTurnstile";
import { Button } from "@/components/ui/Button";
import { DialogDescription, DialogTitle } from "@/components/ui/Dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/Form";
import { Input } from "@/components/ui/Input";
import {
  addEmail,
  requestAddCode,
  requestSignInCode,
} from "@/session/accountRequests";
import type { AccountAnswer, AccountFailure } from "@/session/accountRequests";
import {
  accountAtom,
  checkAccountAtom,
  emailAddedAtom,
  restartAsNewAccount,
  signInAtom,
  signOutAtom,
} from "@/state/accountAtoms";
import { youAtom } from "@/state/blackjackAtoms";

/** Under 16px, a phone zooms in on the field. */
const FIELD_TEXT = "pointer-coarse:text-base";

type Purpose = "add" | "signIn";

/** The account with an email you're on, and the way out of it. */
export function SignedIn({ email, isNew }: { email: string; isNew: boolean }) {
  const isSeated = useAtomValue(youAtom) !== null;
  const signOut = useSetAtom(signOutAtom);
  const [answer, setAnswer] = useState<AccountAnswer | "sent" | null>(null);

  async function leaveAccount() {
    setAnswer("sent");
    const answered = await signOut();
    if (answered === "done") {
      await restartAsNewAccount();
    }
    setAnswer(answered);
  }

  return (
    <>
      <DialogTitle>
        {isNew ? "Your account is saved" : "Your account"}
      </DialogTitle>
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
      {answer !== null && answer !== "sent" && answer !== "done" && (
        <p
          role="alert"
          className="rounded-control bg-negative text-negative-text px-2 py-1
            text-sm"
        >
          {FAILURE_TEXT[answer]}
        </p>
      )}
      <Button
        variant="neutral"
        className="self-end justify-self-end"
        disabled={isSeated || answer === "sent"}
        onClick={() => void leaveAccount()}
      >
        Sign out
      </Button>
    </>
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

function EmailForm({
  email,
  failure,
  onSubmit,
}: {
  email: string;
  failure: AccountFailure | null;
  onSubmit: (email: string) => Promise<AccountAnswer>;
}) {
  const form = useForm({
    resolver: zodResolver(emailFieldsSchema),
    defaultValues: { email },
  });
  const { isSubmitting } = form.formState;
  return (
    <Form {...form}>
      <form
        // The browser's own check would speak before ours.
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) =>
          void form.handleSubmit(async (fields) => {
            const answer = await onSubmit(fields.email);
            if (answer !== "done") {
              form.setError(
                "email",
                { message: FAILURE_TEXT[answer] },
                { shouldFocus: true },
              );
            }
          })(event)
        }
      >
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Email</FormLabel>
              <FormControl>
                <Input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoFocus
                  className={FIELD_TEXT}
                  readOnly={isSubmitting}
                  {...field}
                />
              </FormControl>
              <FormMessage role="alert">
                {failure && FAILURE_TEXT[failure]}
              </FormMessage>
            </FormItem>
          )}
        />
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Sending…" : "Email me a code"}
        </Button>
      </form>
    </Form>
  );
}

function CodeForm({
  isLeavingGuest,
  button,
  onSubmit,
  onResend,
}: {
  isLeavingGuest: boolean;
  button: string;
  onSubmit: (code: string) => Promise<AccountAnswer>;
  onResend: () => Promise<AccountAnswer>;
}) {
  const form = useForm({
    resolver: zodResolver(codeFieldsSchema),
    defaultValues: { code: "" },
  });
  const [resend, setResend] = useState<"idle" | "sending" | "sent">("idle");
  const isBusy = form.formState.isSubmitting || resend === "sending";

  function show(answer: AccountAnswer) {
    if (answer !== "done") {
      form.setError(
        "code",
        { message: FAILURE_TEXT[answer] },
        { shouldFocus: true },
      );
    }
  }

  async function sendAgain() {
    setResend("sending");
    form.reset();
    const answer = await onResend();
    setResend(answer === "done" ? "sent" : "idle");
    form.setFocus("code");
    show(answer);
  }

  return (
    <Form {...form}>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) =>
          void form.handleSubmit(async ({ code }) => {
            setResend("idle");
            show(await onSubmit(code));
          })(event)
        }
      >
        <FormField
          control={form.control}
          name="code"
          render={({ field }) => (
            <FormItem>
              <FormLabel>6-digit code</FormLabel>
              <FormControl>
                <Input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  className={FIELD_TEXT}
                  readOnly={isBusy}
                  {...field}
                />
              </FormControl>
              <FormMessage role="alert" />
            </FormItem>
          )}
        />
        {/* Under the field, which a phone's keyboard would otherwise cover. */}
        {isLeavingGuest && <GuestWarning />}
        <Button type="submit" disabled={isBusy}>
          {form.formState.isSubmitting ? "Checking…" : button}
        </Button>
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="link"
            size="inline"
            disabled={isBusy}
            onClick={() => void sendAgain()}
          >
            {resend === "sending" ? "Sending…" : "Send a new code"}
          </Button>
          <span role="status" className="text-text-muted text-sm">
            {resend === "sent" && "Sent. Use the newest email."}
          </span>
        </div>
      </form>
    </Form>
  );
}

/** An email, then the code sent to it, to add it to the guest you are or to sign in with it. */
export function EmailSteps({ onAdded }: { onAdded: () => void }) {
  const isGuest = useAtomValue(accountAtom) !== null;
  const isSeated = useAtomValue(youAtom) !== null;
  const emailAdded = useSetAtom(emailAddedAtom);
  const checkAccount = useSetAtom(checkAccountAtom);
  const signIn = useSetAtom(signInAtom);
  const [purpose, setPurpose] = useState<Purpose>(isGuest ? "add" : "signIn");
  const [email, setEmail] = useState("");
  const [isSent, setSent] = useState(false);
  const [failure, setFailure] = useState<AccountFailure | null>(null);
  const { hostRef, withToken } = useTurnstile();
  const isAdding = purpose === "add";

  function startOver(next: Purpose, reason: AccountFailure | null = null) {
    setPurpose(next);
    setSent(false);
    setFailure(reason);
  }

  async function sendCode(to: string): Promise<AccountAnswer> {
    const answer = await withToken((token) =>
      isAdding ? requestAddCode(to, token) : requestSignInCode(to, token),
    );
    if (answer === "done") {
      setEmail(to);
      setSent(true);
    } else if (answer === "emailAlreadySet") {
      // Another tab added one, so this shows that account instead.
      await checkAccount();
    }
    return answer;
  }

  async function submitCode(code: string): Promise<AccountAnswer> {
    if (!isAdding) {
      const answer = await withToken((token) => signIn(email, code, token));
      return answer === "done" ? restartAsNewAccount() : answer;
    }
    const answer = await addEmail(email, code);
    if (answer === "done") {
      onAdded();
      emailAdded(email);
    } else if (answer === "emailInUse") {
      startOver("signIn", answer);
    } else if (answer === "emailAlreadySet") {
      await checkAccount();
    }
    return answer;
  }

  function step() {
    if (!isAdding && isSeated) {
      return (
        <DialogDescription>
          Leave your seat first. Then you can sign in to your other account.
        </DialogDescription>
      );
    }
    if (isSent) {
      return (
        <>
          <DialogDescription>
            We emailed <span className="text-text wrap-anywhere">{email}</span>.
            The code lasts 5 minutes. No code in it? The email says what to do.
          </DialogDescription>
          <CodeForm
            isLeavingGuest={!isAdding && isGuest}
            button={isAdding ? "Save account" : "Sign in"}
            onSubmit={submitCode}
            onResend={() => sendCode(email)}
          />
          <Button
            variant="link"
            size="inline"
            className="justify-self-start"
            onClick={() => startOver(purpose)}
          >
            Use a different email
          </Button>
        </>
      );
    }
    return (
      <>
        <DialogDescription>
          {isAdding
            ? "Add your email to keep your credits and play with them in any browser. You can’t change it later."
            : "Use the email you added to your Gambaly account."}
        </DialogDescription>
        {!isAdding && isGuest && <GuestWarning />}
        <EmailForm
          key={purpose}
          email={email}
          failure={failure}
          onSubmit={sendCode}
        />
      </>
    );
  }

  return (
    <>
      <DialogTitle>{isAdding ? "Save your account" : "Sign in"}</DialogTitle>
      {step()}
      {isGuest && !isSent && (
        <Button
          variant="link"
          size="inline"
          className="justify-self-start"
          onClick={() => startOver(isAdding ? "signIn" : "add")}
        >
          {isAdding
            ? "Already have an account? Sign in"
            : "Save this guest account instead"}
        </Button>
      )}
      {/* Out of the grid's flow, so it takes no gap. */}
      <div ref={hostRef} className="absolute" />
    </>
  );
}

export default function AccountScreens() {
  const email = useAtomValue(accountAtom)?.email ?? null;
  const [isNew, setNew] = useState(false);
  return email === null ? (
    <EmailSteps onAdded={() => setNew(true)} />
  ) : (
    <SignedIn email={email} isNew={isNew} />
  );
}
