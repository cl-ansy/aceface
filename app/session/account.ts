import { clearFlag, hasFlag, setFlag } from "@/lib/browserFlags";
import { refusalIn, request } from "@/session/request";

import { API_PATHS, meSchema } from "../../apiContract.ts";
import type { MeAnswer } from "../../apiContract.ts";

const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const EMAIL_ACCOUNT_FLAG = "gambaly.hasEmailAccount";
const ACCOUNT_CHANNEL = "gambaly.account";

export type Account = Readonly<MeAnswer["user"]>;

/** Who the browser's cookie says the player is, and which table has their money. Only a 401 means signed out. */
export async function readAccount(): Promise<
  MeAnswer | "signedOut" | "banned" | "unreachable"
> {
  const response = await request(API_PATHS.me, { cache: "no-store" });
  if (response?.status === UNAUTHORIZED) {
    return "signedOut";
  }
  if (
    response?.status === FORBIDDEN &&
    (await refusalIn(response)) === "banned"
  ) {
    return "banned";
  }
  if (response?.ok !== true) {
    return "unreachable";
  }
  let me: MeAnswer;
  try {
    me = meSchema.parse(await response.json());
  } catch {
    return "unreachable";
  }
  if (me.user.email !== null) {
    rememberEmailAccount();
  }
  return me;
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
