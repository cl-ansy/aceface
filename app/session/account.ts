import { z } from "zod";

import { clearFlag, hasFlag, setFlag } from "@/lib/browserFlags";
import { request } from "@/session/request";

const ME_PATH = "/api/me";
const UNAUTHORIZED = 401;
const EMAIL_ACCOUNT_FLAG = "gambaly.hasEmailAccount";
const ACCOUNT_CHANNEL = "gambaly.account";

export type Account = {
  readonly id: string;
  /** Null for a guest. */
  readonly email: string | null;
  /** What others at a table see. */
  readonly name: string;
  /** Whether you can pick a username, which is once and never as a guest. */
  readonly canPickName: boolean;
};

const meSchema = z.object({
  user: z.object({
    id: z.string(),
    email: z.string().nullable(),
    name: z.string(),
    canPickName: z.boolean(),
  }),
});

/** Who the browser's cookie says the player is. Only a 401 means signed out. */
export async function readAccount(): Promise<
  Account | "signedOut" | "unreachable"
> {
  const response = await request(ME_PATH, { cache: "no-store" });
  if (response?.status === UNAUTHORIZED) {
    return "signedOut";
  }
  if (response?.ok !== true) {
    return "unreachable";
  }
  let account: Account;
  try {
    account = meSchema.parse(await response.json()).user;
  } catch {
    return "unreachable";
  }
  if (account.email !== null) {
    rememberEmailAccount();
  }
  return account;
}

/**
 * Whether this browser was last on an account with an email, or on its way to
 * one with a link. If it has no session then, the player is asked before they
 * become a new guest, who would look like their account with its credits gone.
 */
export function hasEmailAccount(): boolean {
  return hasFlag(EMAIL_ACCOUNT_FLAG);
}

export function rememberEmailAccount(): void {
  setFlag(EMAIL_ACCOUNT_FLAG);
}

export function forgetEmailAccount(): void {
  clearFlag(EMAIL_ACCOUNT_FLAG);
}

/** Tells every tab of this browser, since they share the cookie. */
export function announceAccountChange(): void {
  const channel = new BroadcastChannel(ACCOUNT_CHANNEL);
  channel.postMessage(null);
  channel.close();
}

export function onAccountChange(listener: () => void): () => void {
  const channel = new BroadcastChannel(ACCOUNT_CHANNEL);
  channel.addEventListener("message", listener);
  return () => channel.close();
}
