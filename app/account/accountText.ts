import { z } from "zod";

import type { AccountFailure } from "@/session/accountRequests";

/** The Worker's limits too, in `worker/accounts.ts`. */
export const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
/** The Worker's limits too, in `worker/playerNames.ts`. */
const MIN_NAME_LENGTH = 3;
const MAX_NAME_LENGTH = 16;

export type AccountField = "email" | "currentPassword" | "newPassword" | "name";

const FIELD_SCHEMAS = {
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Enter your email address")),
  currentPassword: z.string().min(1, "Enter your password"),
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

/** What went wrong, and what to do about it. */
export const FAILURE_TEXT: Readonly<Record<AccountFailure, string>> = {
  wrongSignIn:
    "That email and password don’t match. Check both, or reset your password.",
  wrongPassword: "That isn’t your current password. Check it and try again.",
  tooManyGuesses:
    "Too many wrong passwords. Wait 15 minutes, or reset your password.",
  tooManyEmails:
    "Too many emails sent. Try again in an hour, or tomorrow if that doesn’t work.",
  tooManyTries: "Too many tries. Wait a minute and try again.",
  emailNotSent: "We couldn’t send the email. Try again later.",
  emailInUse: "Another account already has this email. Sign in to it instead.",
  alreadySaved:
    "This account is already saved. Sign in with its email and password.",
  invalidEmail: "We can’t use that email. Check it and try again.",
  badLink: "This link is used or too old. Sign in, or ask for a new one.",
  nameTooShort: `Use at least ${MIN_NAME_LENGTH} characters.`,
  nameTooLong: `Use at most ${MAX_NAME_LENGTH} characters.`,
  nameNotAllowed: "That name isn’t allowed. Try another.",
  nameTaken: "That name is taken. Try another.",
  nameAlreadyPicked: "You’ve already picked a name.",
  guestFound:
    "You’re playing as a guest in another tab. Try again if you’re sure you want to leave those credits.",
  checkFailed:
    "We couldn’t check that you’re not a robot. Turn off any ad blocker here and try again.",
  noAnswer: "No answer. Check your connection and try again.",
  failed: "Something went wrong. Refresh the page and try again.",
};
