import { z } from "zod";

import { CAPTCHA_HEADER, request } from "@/session/request";

const AUTH_PATH = "/api/auth";
const TOO_MANY_REQUESTS = 429;

/**
 * Why an account request didn't go through. `wrongCode` is an expired code or
 * one with no tries left too: the server doesn't tell them apart, since that
 * would tell a stranger which emails have accounts. `guestFound` is a guest
 * made in another tab, whose credits signing in would lose.
 */
export type AccountFailure =
  | "wrongCode"
  | "tooManyEmails"
  | "tooManyTries"
  | "emailNotSent"
  | "emailInUse"
  | "emailAlreadySet"
  | "invalidEmail"
  | "guestFound"
  | "checkFailed"
  | "noAnswer"
  | "failed";

export type AccountAnswer = "done" | AccountFailure;

const FAILURES: ReadonlyMap<string, AccountFailure> = new Map([
  ["INVALID_OTP", "wrongCode"],
  ["TOO_MANY_EMAILS", "tooManyEmails"],
  ["EMAIL_NOT_SENT", "emailNotSent"],
  ["EMAIL_IN_USE", "emailInUse"],
  ["EMAIL_ALREADY_SET", "emailAlreadySet"],
  ["INVALID_EMAIL", "invalidEmail"],
  ["VERIFICATION_FAILED", "checkFailed"],
]);

/** Emails a guest a code to add the email. It's `done` for an email in use too, whose owner is told instead. */
export function requestAddCode(
  email: string,
  token: string,
): Promise<AccountAnswer> {
  return post("/email-otp/request-email-change", { newEmail: email }, token);
}

export function addEmail(email: string, code: string): Promise<AccountAnswer> {
  return post("/email-otp/change-email", { newEmail: email, otp: code });
}

/** Emails a code to sign in. It's `done` for an email with no account too, whose owner is told instead. */
export function requestSignInCode(
  email: string,
  token: string,
): Promise<AccountAnswer> {
  return post(
    "/email-otp/send-verification-otp",
    { email, type: "sign-in" },
    token,
  );
}

/** Puts the browser's cookie on the account with this email, in place of any guest's. */
export function signIn(
  email: string,
  code: string,
  token: string,
): Promise<AccountAnswer> {
  return post("/sign-in/email-otp", { email, otp: code }, token);
}

export function signOut(): Promise<AccountAnswer> {
  return post("/sign-out", {});
}

async function post(
  path: string,
  body: Readonly<Record<string, string>>,
  token?: string,
): Promise<AccountAnswer> {
  const headers = new Headers({ "content-type": "application/json" });
  if (token !== undefined) {
    headers.set(CAPTCHA_HEADER, token);
  }
  const response = await request(`${AUTH_PATH}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  if (response === null) {
    return "noAnswer";
  }
  return response.ok ? "done" : failureIn(response);
}

const failureSchema = z.object({ code: z.string() });

async function failureIn(response: Response): Promise<AccountFailure> {
  let code: string | undefined;
  try {
    code = failureSchema.parse(await response.json()).code;
  } catch {
    // Better Auth's own limit has no code, and a server that broke has no JSON.
  }
  return (
    FAILURES.get(code ?? "") ??
    (response.status === TOO_MANY_REQUESTS ? "tooManyTries" : "failed")
  );
}
