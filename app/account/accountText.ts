import { z } from "zod";

import {
  FAILED_TEXT,
  NO_ANSWER_TEXT,
  SESSION_ENDED_TEXT,
} from "@/lib/failureText";
import type { AccountFailure } from "@/state/accountAtoms";

import {
  durationText,
  GUESS_WINDOW_SECONDS,
  MAX_PASSWORD_LENGTH,
  MAX_USERNAME_LENGTH,
  MIN_PASSWORD_LENGTH,
  MIN_USERNAME_LENGTH,
} from "../../apiContract.ts";

export type AccountField = "email" | "currentPassword" | "newPassword" | "name";

const FIELD_SCHEMAS = {
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Enter your email address")),
  currentPassword: z
    .string()
    .min(1, "Enter your password")
    .max(
      MAX_PASSWORD_LENGTH,
      "That isn’t your password. Check it and try again.",
    ),
  newPassword: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`)
    .max(MAX_PASSWORD_LENGTH, `Use at most ${MAX_PASSWORD_LENGTH} characters`),
  // Only the server knows which names it takes.
  name: z.string().trim().min(1, "Enter a name"),
} satisfies Record<AccountField, z.ZodType<string, string>>;

/** Checks the fields a form shows. The rest stay empty. */
export function accountFieldsSchema(shown: ReadonlyArray<AccountField>) {
  const schemaOf = (field: AccountField): z.ZodType<string, string> =>
    shown.includes(field) ? FIELD_SCHEMAS[field] : z.string();
  return z.object({
    email: schemaOf("email"),
    currentPassword: schemaOf("currentPassword"),
    newPassword: schemaOf("newPassword"),
    name: schemaOf("name"),
  });
}

/** The field a failure is about. The rest show under the last one. */
const FAILURE_FIELDS: Readonly<Partial<Record<AccountFailure, AccountField>>> =
  {
    invalidEmail: "email",
    wrongPassword: "currentPassword",
    tooManyGuesses: "currentPassword",
  };

/** The field to show a failure under, of those a form shows. */
export function failureField(
  reason: AccountFailure,
  shown: ReadonlyArray<AccountField>,
): AccountField {
  return FAILURE_FIELDS[reason] ?? shown.at(-1) ?? "email";
}

/** What went wrong, and what to do about it. */
export const FAILURE_TEXT: Readonly<Record<AccountFailure, string>> = {
  wrongSignIn:
    "That email and password don’t match. Check both, or reset your password.",
  wrongPassword: "That isn’t your current password. Check it and try again.",
  tooManyGuesses: `Too many wrong passwords. Wait ${durationText(GUESS_WINDOW_SECONDS)}, or reset your password.`,
  tooManyEmails:
    "Too many emails sent. Try again in an hour, or in 24 hours if that doesn’t work.",
  tooManyTries: "Too many tries. Wait a minute and try again.",
  emailNotSent: "We couldn’t send the email. Try again later.",
  emailInUse: "Another account already has this email. Sign in to it instead.",
  alreadySaved:
    "This guest already has an account. Sign in with its email and password.",
  invalidEmail: "We can’t use that email. Check it and try again.",
  badLink: "This link is used or too old. Sign in, or ask for a new one.",
  badSaveLink:
    "This link is used or too old. Sign in if you’ve set a password, or ask for a new link in the browser you play in.",
  nameTooShort: `Use at least ${MIN_USERNAME_LENGTH} characters.`,
  nameTooLong: `Use at most ${MAX_USERNAME_LENGTH} characters.`,
  nameNotAllowed:
    "That name isn’t allowed. Use plain letters, numbers and spaces, with only '\u00a0&\u00a0!\u00a0?\u00a0- as punctuation, and no swearing or words like guest or admin.",
  nameTaken: "That name is taken. Try another.",
  nameAlreadyPicked: "You’ve already picked a name.",
  guestFound:
    "You’re playing as a guest in another tab. Try again if you’re sure you want to leave those credits.",
  accountFound:
    "You’re signed in to another account in another tab. Try again to sign out of it and use this link.",
  seated:
    "A table still has your credits. Leave your seat there, or wait for your round to end, then try again.",
  banned:
    "The player signed in on this browser is banned. Use another browser.",
  sessionEnded: SESSION_ENDED_TEXT,
  checkFailed:
    "We couldn’t check that you’re not a robot. Turn off any ad blocker here and try again.",
  noAnswer: NO_ANSWER_TEXT,
  failed: FAILED_TEXT,
};
