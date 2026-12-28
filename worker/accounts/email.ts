import { durationText, LINK_SECONDS } from "../../apiContract.ts";

/** Its domain has to be onboarded: README, Email. */
const SENDER = { name: "Gambaly", email: "accounts@gambaly.com" };

/** What an email tells the person who owns the address. */
export type EmailContent =
  | { readonly kind: "save"; readonly link: string }
  | { readonly kind: "reset"; readonly link: string }
  | { readonly kind: "emailInUse"; readonly link: string }
  | { readonly kind: "noAccount" };

const LINK_LINE = `The link works once, for ${durationText(LINK_SECONDS)}. Don't share it with anyone.`;
const IGNORE_LINE = "If this wasn't you, you can ignore this email.";

/**
 * Rejects when the Email Service doesn't take the email. A link is a key to an
 * account, so it's never logged, or put in a subject, which the service keeps.
 */
export async function sendEmail(
  sender: SendEmail,
  to: string,
  content: EmailContent,
): Promise<void> {
  const { subject, lines } = emailText(content);
  await sender.send({
    from: SENDER,
    to,
    subject,
    text: lines.join("\n\n"),
  });
}

function emailText(content: EmailContent): {
  subject: string;
  lines: ReadonlyArray<string>;
} {
  switch (content.kind) {
    case "save":
      return {
        subject: "Create your Gambaly account",
        lines: [
          "Open this link to choose a password and create a Gambaly account with this email and your guest credits:",
          content.link,
          LINK_LINE,
          IGNORE_LINE,
        ],
      };
    case "reset":
      return {
        subject: "Reset your Gambaly password",
        lines: [
          "Open this link to set a new password for your Gambaly account:",
          content.link,
          LINK_LINE,
          IGNORE_LINE,
        ],
      };
    case "emailInUse":
      return {
        subject: "Your Gambaly account",
        lines: [
          "Someone asked to create an account with this email, but a Gambaly account already has it.",
          "If it's yours, sign in with your password. If you don't know it, open this link to set a new one for that account:",
          content.link,
          LINK_LINE,
          IGNORE_LINE,
        ],
      };
    case "noAccount":
      return {
        subject: "Your Gambaly password",
        lines: [
          "Someone asked to reset the password of a Gambaly account with this email, but no account uses it.",
          "If you have an account, try the other emails you use. If you play as a guest, you can create an account with this email and keep your credits.",
          IGNORE_LINE,
        ],
      };
  }
}
