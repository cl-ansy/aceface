import { z } from "zod";

import type { AccountFailure } from "@/session/accountRequests";

export const emailFieldsSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Enter your email address")),
});

export const codeFieldsSchema = z.object({
  code: z
    .string()
    .transform((text) => text.replaceAll(/\s/g, ""))
    .pipe(z.string().regex(/^\d{6}$/, "Enter the 6 digits from the email")),
});

/** What went wrong, and what to do about it. */
export const FAILURE_TEXT: Readonly<Record<AccountFailure, string>> = {
  wrongCode:
    "That code didn’t work. Check it, or send a new one if it’s over 5 minutes old or you’ve tried 3 times.",
  tooManyEmails:
    "Too many emails sent. Try again in an hour, or tomorrow if that doesn’t work.",
  tooManyTries: "Too many tries. Wait a minute and try again.",
  emailNotSent: "We couldn’t send the email. Try again later.",
  emailInUse: "Another account already has this email. Sign in to it instead.",
  emailAlreadySet: "This account already has an email.",
  invalidEmail: "We can’t use that email. Check it and try again.",
  guestFound:
    "You’re playing as a guest in another tab. Sign in again if you’re sure you want to leave those credits.",
  checkFailed:
    "We couldn’t check that you’re not a robot. Turn off any ad blocker here and try again.",
  noAnswer: "No answer. Check your connection and try again.",
  failed: "Something went wrong. Refresh the page and try again.",
};
