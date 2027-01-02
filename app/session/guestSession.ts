import {
  announceAccountChange,
  hasEmailAccount,
  onAccountChange,
  readAccount,
} from "@/session/account";
import { CAPTCHA_HEADER, request } from "@/session/request";

import { AUTH_BASE_PATH, AUTH_PATHS } from "../../apiContract.ts";
import type { MeAnswer } from "../../apiContract.ts";

const GUEST_SIGN_IN_PATH = `${AUTH_BASE_PATH}${AUTH_PATHS.guestSignIn}`;
const SIGN_IN_LOCK = "gambaly.guestSignIn";
const FORBIDDEN = 403;

/** How long to wait for another tab to finish making the guest. */
export const LOCK_TIMEOUT_MS = 30_000;

/**
 * `refused` is a visitor Turnstile doesn't pass, `unsupported` a browser that
 * can't lock or doesn't keep the cookie, which no retry changes,
 * `unreachable` anything that says nothing about who they are, `signedOut` a
 * player whose account has an email, who can sign in to it again, and `banned`
 * one an admin banned, who keeps their session.
 */
export type SignInResult =
  | "signedIn"
  | "refused"
  | "unsupported"
  | "unreachable"
  | "signedOut"
  | "banned";

export type GuestSession = {
  /**
   * Finds the player's session, or makes them a guest when they have none and
   * this browser had no account with an email. Calls made while one is under
   * way share its answer, and its Turnstile box.
   */
  signIn(): Promise<SignInResult>;
};

type Found = "signedIn" | "signedOut" | "banned" | "unreachable";

/** `accountChanged` is a try another one has to follow. */
type TryResult = SignInResult | "accountChanged";

/**
 * One for the page, or its lobby and its table could each show a Turnstile box.
 * `requestToken` rejects once its signal aborts, which a change of account
 * does, in another tab or by a link opened in this one.
 * `onAccount` hears what `/api/me` says of the player each time it's asked,
 * null once they're signed out.
 */
export function createGuestSession(
  requestToken: (signal: AbortSignal) => Promise<string>,
  onAccount: (me: MeAnswer | null) => void,
): GuestSession {
  let underWay: Promise<SignInResult> | null = null;

  /**
   * Only `signedOut` makes a new guest. Its cookie replaces the old one, which
   * is a guest's only key to their wallet.
   */
  async function findAccount(): Promise<Found> {
    const me = await readAccount();
    if (typeof me === "string") {
      return me;
    }
    onAccount(me);
    return "signedIn";
  }

  async function createGuest(token: string): Promise<SignInResult> {
    const response = await request(GUEST_SIGN_IN_PATH, {
      method: "POST",
      headers: { [CAPTCHA_HEADER]: token },
    });
    if (response?.status === FORBIDDEN) {
      return "refused";
    }
    if (response?.ok !== true) {
      return "unreachable";
    }
    // Opens their wallet, which the table can't report before then. A browser
    // that didn't keep the cookie would become a new guest on every try.
    const account = await findAccount();
    if (account === "signedOut") {
      return "unsupported";
    }
    // A signed-out tab would otherwise sign in over this guest without a word.
    announceAccountChange();
    return account;
  }

  async function signInAsGuest(
    accountChanged: AbortSignal,
  ): Promise<TryResult> {
    let token: string;
    try {
      token = await requestToken(accountChanged);
    } catch (error) {
      if (accountChanged.aborted) {
        return "accountChanged";
      }
      // oxlint-disable-next-line no-console -- Turnstile's error code is all there is to go on
      console.error(error);
      return "refused";
    }
    // Locked only once the token is here: it can take a visitor's click, and
    // another tab would wait for it without showing why.
    const signal = AbortSignal.timeout(LOCK_TIMEOUT_MS);
    try {
      return await navigator.locks.request(
        SIGN_IN_LOCK,
        { signal },
        async () => {
          const account = await findAccount();
          if (account !== "signedOut") {
            return account;
          }
          // A link opened since the first look sets it.
          if (hasEmailAccount()) {
            onAccount(null);
            return "signedOut";
          }
          return createGuest(token);
        },
      );
    } catch (error) {
      if (signal.aborted) {
        return "unreachable";
      }
      // Never without the lock, or two tabs could make a guest each and lose one's wallet.
      // oxlint-disable-next-line no-console -- says which browser setting is in the way
      console.error(error);
      return "unsupported";
    }
  }

  async function trySignIn(): Promise<TryResult> {
    const change = new AbortController();
    // Before the first look, or a guest made right after it would be missed.
    const stopListening = onAccountChange(() => {
      change.abort();
    });
    try {
      const account = await findAccount();
      if (account !== "signedOut") {
        return account;
      }
      if (hasEmailAccount()) {
        onAccount(null);
        return "signedOut";
      }
      return await signInAsGuest(change.signal);
    } finally {
      stopListening();
    }
  }

  async function signIn(): Promise<SignInResult> {
    let result = await trySignIn();
    while (result === "accountChanged") {
      result = await trySignIn();
    }
    return result;
  }

  return {
    signIn() {
      underWay ??= signIn().finally(() => {
        underWay = null;
      });
      return underWay;
    },
  };
}
