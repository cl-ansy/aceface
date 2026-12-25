import { z } from "zod";

import { CAPTCHA_HEADER, request } from "@/session/request";

import { AUTH_BASE_PATH, AUTH_PATHS } from "../../apiContract.ts";
import type {
  AccountBodies,
  AccountErrorCode,
  LinkPurpose,
  OwnAccountErrorCode,
} from "../../apiContract.ts";

const TOO_MANY_REQUESTS = 429;

/**
 * Why an account request didn't go through. `wrongSignIn` is an email with no
 * account too: the server doesn't tell them apart, since that would tell a
 * stranger which emails have accounts. `guestFound` is a guest made in another
 * tab, whose credits signing in would lose. `seated` is a seat that has to be
 * left first. `badSaveLink` is a `badLink` that was to save a guest.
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
  | "nameAlreadyPicked"
  | "invalidEmail"
  | "badLink"
  | "badSaveLink"
  | "nameTooShort"
  | "nameTooLong"
  | "nameNotAllowed"
  | "nameTaken"
  | "guestFound"
  | "seated"
  | "sessionEnded"
  | "checkFailed"
  | "noAnswer"
  | "failed";

export type AccountAnswer = "done" | AccountFailure;

const FAILURES = {
  INVALID_EMAIL_OR_PASSWORD: "wrongSignIn",
  UNAUTHORIZED: "sessionEnded",
  INVALID_PASSWORD: "wrongPassword",
  TOO_MANY_GUESSES: "tooManyGuesses",
  TOO_MANY_EMAILS: "tooManyEmails",
  EMAIL_NOT_SENT: "emailNotSent",
  EMAIL_IN_USE: "emailInUse",
  ALREADY_SAVED: "alreadySaved",
  NAME_ALREADY_PICKED: "nameAlreadyPicked",
  INVALID_EMAIL: "invalidEmail",
  INVALID_TOKEN: "badLink",
  INVALID_BODY: "failed",
  BODY_TOO_LARGE: "failed",
  NOT_SAVED: "failed",
  USERNAME_TOO_SHORT: "nameTooShort",
  USERNAME_TOO_LONG: "nameTooLong",
  INVALID_USERNAME: "nameNotAllowed",
  USERNAME_IS_ALREADY_TAKEN: "nameTaken",
  VERIFICATION_FAILED: "checkFailed",
} as const satisfies Record<OwnAccountErrorCode, AccountFailure> &
  Partial<Record<AccountErrorCode, AccountFailure>>;

/** A map, since the server can send any string and an object also finds the names it inherits. */
const FAILURE_BY_CODE: ReadonlyMap<string, AccountFailure> = new Map(
  Object.entries(FAILURES),
);

const LINK_ROUTES = {
  save: "requestSave",
  reset: "requestReset",
} as const satisfies Record<LinkPurpose, keyof AccountBodies>;

/** Emails a link to set a password. It's `done` when the email can't have one too, and its owner is told why instead. */
export function requestLink(
  purpose: LinkPurpose,
  email: string,
  token: string,
): Promise<AccountAnswer> {
  return post(LINK_ROUTES[purpose], { email }, token);
}

/** Sets the password a link is for and signs in, as `signIn` does. */
export function setPassword(
  linkToken: string,
  newPassword: string,
): Promise<AccountAnswer> {
  return post("setPassword", { token: linkToken, newPassword });
}

/** Puts the browser's cookie on the account with this email, in place of any guest's. */
export function signIn(
  email: string,
  password: string,
  token: string,
): Promise<AccountAnswer> {
  return post("signIn", { email, password }, token);
}

export function changePassword(
  currentPassword: string,
  newPassword: string,
): Promise<AccountAnswer> {
  return post("changePassword", { currentPassword, newPassword });
}

/** Picks a saved player's name for good, which others at a table see. */
export function pickName(name: string): Promise<AccountAnswer> {
  // A phone types curly apostrophes, which the server refuses.
  return post("updateUser", { username: name.replaceAll(/[‘’]/g, "'") });
}

export function signOut(): Promise<AccountAnswer> {
  return post("signOut", {});
}

async function post<Route extends keyof AccountBodies>(
  route: Route,
  body: AccountBodies[Route],
  token?: string,
): Promise<AccountAnswer> {
  const headers = new Headers({ "content-type": "application/json" });
  if (token !== undefined) {
    headers.set(CAPTCHA_HEADER, token);
  }
  const response = await request(`${AUTH_BASE_PATH}${AUTH_PATHS[route]}`, {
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
  let code = "";
  try {
    code = failureSchema.parse(await response.json()).code;
  } catch {
    // Better Auth's own limit has no code, and a server that broke has no JSON.
  }
  return (
    FAILURE_BY_CODE.get(code) ??
    (response.status === TOO_MANY_REQUESTS ? "tooManyTries" : "failed")
  );
}
