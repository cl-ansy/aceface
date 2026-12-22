/** Its domain has to be onboarded: README, Email. */
const SENDER = { name: "Gambaly", email: "codes@gambaly.com" };
export const CODE_MINUTES = 5;

/** What an email tells the person who owns the address. */
export type EmailContent =
  | { readonly kind: "signInCode"; readonly code: string }
  | { readonly kind: "addEmailCode"; readonly code: string }
  | { readonly kind: "noAccount" }
  | { readonly kind: "alreadyHasAccount" };

const IGNORE_LINE = "If this wasn't you, you can ignore this email.";

/** Rejects when the Email Service doesn't take the email. */
export async function sendEmail(
  sender: SendEmail,
  to: string,
  content: EmailContent,
): Promise<void> {
  // The Email Service's activity log keeps subjects, so a code never goes in one.
  const { subject, lines } = emailText(content);
  await sender.send({
    from: SENDER,
    to,
    subject,
    text: [...lines, IGNORE_LINE].join("\n\n"),
  });
  // Only the dev server has this. Every build removes it, even one made with
  // NODE_ENV=development, which would keep import.meta.env.DEV.
  if (import.meta.hot !== undefined && "code" in content) {
    // oxlint-disable-next-line no-console
    console.log(`Email code for ${to}: ${content.code}`);
  }
}

function emailText(content: EmailContent): {
  subject: string;
  lines: ReadonlyArray<string>;
} {
  switch (content.kind) {
    case "signInCode":
      return {
        subject: "Your Gambaly sign-in code",
        lines: [
          `Your code to sign in to Gambaly is ${content.code}.`,
          `It works once, for ${CODE_MINUTES} minutes. Don't share it with anyone.`,
        ],
      };
    case "addEmailCode":
      return {
        subject: "Your Gambaly email code",
        lines: [
          `Your code to add this email to your Gambaly account is ${content.code}.`,
          `It works once, for ${CODE_MINUTES} minutes. Don't share it with anyone.`,
        ],
      };
    case "noAccount":
      return {
        subject: "Signing in to Gambaly",
        lines: [
          "Someone tried to sign in to Gambaly with this email, but no account uses it.",
          "To keep your guest account, add this email to it instead of signing in.",
        ],
      };
    case "alreadyHasAccount":
      return {
        subject: "You already have a Gambaly account",
        lines: [
          "Someone tried to add this email to a guest account, but a Gambaly account already uses it.",
          "To play on that account, sign in with this email instead.",
        ],
      };
  }
}
