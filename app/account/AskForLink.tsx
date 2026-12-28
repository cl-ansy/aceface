import { useState } from "react";
import type { ReactNode } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { AccountForm } from "@/account/AccountForm";
import { Failure, failureOf, LinkButton } from "@/account/AccountParts";
import type { WithToken } from "@/account/useTurnstile";
import { Button } from "@/components/ui/Button";
import { DialogDescription, DialogTitle } from "@/components/ui/Dialog";
import { requestLink } from "@/session/accountRequests";
import { checkAccountAtom, sentLinkAtom } from "@/state/accountAtoms";
import type { AccountAnswer } from "@/state/accountAtoms";
import { debtCentsAtom } from "@/state/blackjackAtoms";

import { durationText, LINK_SECONDS } from "../../apiContract.ts";
import type { LinkPurpose } from "../../apiContract.ts";

const CLEARS_DEBT_INTRO =
  "You’ll keep your credits and clear your debt. We’ll email you a link to choose a password.";

const ASK_TEXT: Readonly<
  Record<LinkPurpose, { title: string; intro: string }>
> = {
  save: {
    title: "Create an account",
    intro:
      "You’ll keep your credits. We’ll email you a link to choose a password.",
  },
  reset: {
    title: "Reset your password",
    intro: "We’ll email you a link to set a new one.",
  },
};

/** Asks for a link to set a password, then says which inbox to check. */
export function AskForLink({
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
