import { isOk, requestStatus } from "@/session/request";

const ME_PATH = "/api/me";
const GUEST_SIGN_IN_PATH = "/api/auth/sign-in/anonymous";
const CAPTCHA_HEADER = "x-captcha-response";
const SIGN_IN_LOCK = "gambaly.guestSignIn";
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;

/** How long to wait for another tab to finish making the guest. */
export const LOCK_TIMEOUT_MS = 30_000;

/**
 * `refused` is a visitor Turnstile doesn't pass, `unsupported` a browser that
 * can't lock or doesn't keep the cookie, which no retry changes, and
 * `unreachable` anything that says nothing about who they are.
 */
export type SignInResult =
  "signedIn" | "refused" | "unsupported" | "unreachable";

export type GuestSession = {
  /** Finds the player's session, or makes them a guest when they have none. */
  signIn(): Promise<SignInResult>;
};

type Account = "signedIn" | "signedOut" | "unreachable";

export function createGuestSession(
  requestToken: () => Promise<string>,
): GuestSession {
  async function signInAsGuest(): Promise<SignInResult> {
    let token: string;
    try {
      token = await requestToken();
    } catch (error) {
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
          return account === "signedOut" ? createGuest(token) : account;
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

  return {
    async signIn() {
      const account = await findAccount();
      return account === "signedOut" ? signInAsGuest() : account;
    },
  };
}

/**
 * Only a 401 means signed out. A new guest's cookie replaces the old one, which
 * is the player's only key to their wallet.
 */
async function findAccount(): Promise<Account> {
  const status = await requestStatus(ME_PATH, { cache: "no-store" });
  if (status === UNAUTHORIZED) {
    return "signedOut";
  }
  return isOk(status) ? "signedIn" : "unreachable";
}

async function createGuest(token: string): Promise<SignInResult> {
  const status = await requestStatus(GUEST_SIGN_IN_PATH, {
    method: "POST",
    headers: { [CAPTCHA_HEADER]: token },
  });
  if (status === FORBIDDEN) {
    return "refused";
  }
  if (!isOk(status)) {
    return "unreachable";
  }
  // Opens their wallet, which the table can't report before then. A browser
  // that didn't keep the cookie would become a new guest on every try.
  const account = await findAccount();
  return account === "signedOut" ? "unsupported" : account;
}
