import { useEffect, useRef } from "react";

import { requestTurnstileToken, turnstileSiteKey } from "@/session/turnstile";

/** Turnstile for requests made in a dialog: its box shows in the element with `hostRef`, and goes when that does. */
export function useTurnstile() {
  const hostRef = useRef<HTMLDivElement>(null);
  const closedRef = useRef(new AbortController());
  useEffect(() => {
    const closed = new AbortController();
    closedRef.current = closed;
    return () => closed.abort();
  }, []);

  /** Sends a request with a token of its own, since each works once. */
  async function withToken<Answer>(
    send: (token: string) => Promise<Answer>,
  ): Promise<Answer | "checkFailed" | "noAnswer"> {
    let token: string;
    try {
      token = await requestTurnstileToken(turnstileSiteKey(location.hostname), {
        host: hostRef.current ?? undefined,
        signal: closedRef.current.signal,
      });
    } catch (error) {
      // oxlint-disable-next-line no-console -- Turnstile's error code is all there is to go on
      console.error(error);
      return navigator.onLine ? "checkFailed" : "noAnswer";
    }
    return send(token);
  }

  return { hostRef, withToken };
}

export type WithToken = ReturnType<typeof useTurnstile>["withToken"];
