/** Its domain has to be onboarded: README, Email. */
const SENDER = { name: "Gambaly", email: "accounts@gambaly.com" };

/** What an email tells the person who owns the address. */
export type EmailContent =
  | { readonly kind: "confirmEmail"; readonly link: string }
  | { readonly kind: "resetPassword"; readonly link: string }
  | { readonly kind: "noAccount" };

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
    case "confirmEmail":
      return {
        subject: "Confirm your email for Gambaly",
        lines: [
          "You saved a Gambaly account with this email. Open this link to confirm it's yours:",
          content.link,
          "The link works for a day.",
          "If you didn't save an account, don't open the link. Someone else used your email, and they can't confirm it without you.",
        ],
      };
    case "resetPassword":
      return {
        subject: "Reset your Gambaly password",
        lines: [
          "Open this link to set a new password for your Gambaly account:",
          content.link,
          "The link works once, for an hour. Don't share it with anyone.",
          IGNORE_LINE,
        ],
      };
    case "noAccount":
      return {
        subject: "Your Gambaly password",
        lines: [
          "Someone asked to reset the password of a Gambaly account with this email, but no account uses it.",
          "If you have an account, try the other emails you use. If you play as a guest, save your account with this email instead.",
          IGNORE_LINE,
        ],
      };
  }
}
