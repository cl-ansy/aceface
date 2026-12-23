import { z } from "zod";

import { CAPTCHA_HEADER, request } from "@/session/request";

const AUTH_PATH = "/api/auth";
const TOO_MANY_REQUESTS = 429;

/**
 * Why an account request didn't go through. `wrongSignIn` is an email with no
 * account too: the server doesn't tell them apart, since that would tell a
 * stranger which emails have accounts. `guestFound` is a guest made in another
 * tab, whose credits signing in would lose.
 */
export type AccountFailure =
  | "wrongSignIn"
  | "wrongPassword"
  | "tooManyGuesses"
  | "tooManyEmails"
  | "tooManyTries"
  | "emailNotSent"
  | "emailInUse"
  | "alreadySaved"
  | "alreadyConfirmed"
  | "invalidEmail"
  | "badLink"
  | "guestFound"
  | "checkFailed"
  | "noAnswer"
  | "failed";

export type AccountAnswer = "done" | AccountFailure;
/** `linkNotSent` is done too, but for the email with the link to confirm it. */
export type EmailAnswer = AccountAnswer | "linkNotSent";

const FAILURES: ReadonlyMap<string, AccountFailure> = new Map([
  ["INVALID_EMAIL_OR_PASSWORD", "wrongSignIn"],
  ["INVALID_PASSWORD", "wrongPassword"],
  ["TOO_MANY_GUESSES", "tooManyGuesses"],
  ["TOO_MANY_EMAILS", "tooManyEmails"],
  ["EMAIL_NOT_SENT", "emailNotSent"],
  ["EMAIL_IN_USE", "emailInUse"],
  ["ALREADY_SAVED", "alreadySaved"],
  ["ALREADY_CONFIRMED", "alreadyConfirmed"],
  ["INVALID_EMAIL", "invalidEmail"],
  ["INVALID_TOKEN", "badLink"],
  ["VERIFICATION_FAILED", "checkFailed"],
]);

/** Gives the guest an email and a password, and emails a link to confirm it. */
export function saveAccount(
  email: string,
  password: string,
  token: string,
): Promise<EmailAnswer> {
  return postEmail("/save-account", { email, password }, token);
}

/** Changes an email that isn't confirmed yet, and emails the new one a link. */
export function correctEmail(
  email: string,
  password: string,
  token: string,
): Promise<EmailAnswer> {
  return postEmail("/correct-email", { email, password }, token);
}

export function sendConfirmation(token: string): Promise<AccountAnswer> {
  return post("/send-confirmation", {}, token);
}

export function confirmEmail(linkToken: string): Promise<AccountAnswer> {
  return post("/confirm-email", { token: linkToken });
}

/** Puts the browser's cookie on the account with this email, in place of any guest's. */
export function signIn(
  email: string,
  password: string,
  token: string,
): Promise<AccountAnswer> {
  return post("/sign-in/email", { email, password }, token);
}

/** Emails a link to set a new password. It's `done` for an email with no account too, whose owner is told instead. */
export function requestReset(
  email: string,
  token: string,
): Promise<AccountAnswer> {
  return post("/request-password-reset", { email }, token);
}

/** Sets a new password and signs in, as `signIn` does. */
export function resetPassword(
  linkToken: string,
  newPassword: string,
): Promise<AccountAnswer> {
  return post("/reset-password", { token: linkToken, newPassword });
}

export function changePassword(
  currentPassword: string,
  newPassword: string,
): Promise<AccountAnswer> {
  return post("/change-password", { currentPassword, newPassword });
}

export function signOut(): Promise<AccountAnswer> {
  return post("/sign-out", {});
}

type Body = Readonly<Record<string, string>>;

async function post(
  path: string,
  body: Body,
  token?: string,
): Promise<AccountAnswer> {
  const { failure } = await send(path, body, token);
  return failure ?? "done";
}

const emailAnswerSchema = z.object({ isLinkSent: z.boolean() });

async function postEmail(
  path: string,
  body: Body,
  token: string,
): Promise<EmailAnswer> {
  const { response, failure } = await send(path, body, token);
  if (failure !== undefined) {
    return failure;
  }
  const answer = await parseJson(response, emailAnswerSchema);
  return answer?.isLinkSent === true ? "done" : "linkNotSent";
}

type Sent =
  | { readonly response: Response; readonly failure?: undefined }
  | { readonly response?: undefined; readonly failure: AccountFailure };

async function send(path: string, body: Body, token?: string): Promise<Sent> {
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
    return { failure: "noAnswer" };
  }
  return response.ok ? { response } : { failure: await failureIn(response) };
}

const failureSchema = z.object({ code: z.string() });

async function failureIn(response: Response): Promise<AccountFailure> {
  // Better Auth's own limit has no code, and a server that broke has no JSON.
  const body = await parseJson(response, failureSchema);
  return (
    FAILURES.get(body?.code ?? "") ??
    (response.status === TOO_MANY_REQUESTS ? "tooManyTries" : "failed")
  );
}

/** The response's body, or null when it isn't what was expected. */
async function parseJson<Body>(
  response: Response,
  schema: z.ZodType<Body>,
): Promise<Body | null> {
  try {
    return schema.parse(await response.json());
  } catch {
    return null;
  }
}
