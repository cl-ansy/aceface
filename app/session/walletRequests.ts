import { refusalIn, request } from "@/session/request";

import { API_PATHS, IDEMPOTENCY_KEY_HEADER } from "../../apiContract.ts";
import type { RepaymentRequest, RouteError } from "../../apiContract.ts";

const UNAUTHORIZED = 401;
/**
 * The answers that say this request changed nothing: it was no good, or the
 * wallet refused it, as it does a key already used for another amount. Any
 * other failure can follow a try that did go through.
 */
const REFUSALS: ReadonlySet<number> = new Set([400, 409]);
/** How long to wait before each retry of a request without an answer. */
export const RETRY_WAITS_MS: ReadonlyArray<number> = [1000, 3000];

/** The server no longer knows who the player is, so no retry gets an answer. An earlier try may have gone through. */
export class SessionEndedError extends Error {
  override readonly name = "SessionEndedError";
}

/*
 * Each says whether the wallet has the change, and rejects when that isn't
 * known, at once and with a SessionEndedError when the session has ended. The table sends the wallet itself, to every tab the player has open.
 */

export function requestMarker(key: string): Promise<boolean> {
  return post(API_PATHS.markers, key);
}

export function requestRepayment(
  amountCents: number,
  key: string,
): Promise<boolean> {
  return post(
    API_PATHS.repayments,
    key,
    JSON.stringify({ amountCents } satisfies RepaymentRequest),
  );
}

/** Has no key of its own: the server allows one a day. */
export async function requestBankruptcy(): Promise<boolean> {
  const { isDone, reason, isRetry } = await answerTo(
    API_PATHS.bankruptcies,
    null,
  );
  if (isDone || !isRetry) {
    return isDone;
  }
  // With no debt left the lost try went through, on a UTC day that has ended since.
  if (reason === "noDebt") {
    return true;
  }
  // The lost try can have gone through, and the player taken a marker since.
  throw new Error(`No telling whether the bankruptcy went through: ${reason}`);
}

async function post(
  path: string,
  key: string,
  body?: string,
): Promise<boolean> {
  return (await answerTo(path, key, body)).isDone;
}

type Answer = {
  readonly isDone: boolean;
  /** Why the wallet refused. */
  readonly reason: RouteError | null;
  /** Whether an earlier try got no answer, so it may have gone through. */
  readonly isRetry: boolean;
};

/** Every try has the same key, so one that arrived without its answer coming back counts once. */
async function answerTo(
  path: string,
  key: string | null,
  body?: string,
): Promise<Answer> {
  const headers = new Headers();
  if (key !== null) {
    headers.set(IDEMPOTENCY_KEY_HEADER, key);
  }
  for (const waitMs of [0, ...RETRY_WAITS_MS]) {
    const isRetry = waitMs > 0;
    if (isRetry) {
      await new Promise((resolve) => {
        setTimeout(resolve, waitMs);
      });
    }
    const response = await request(path, { method: "POST", headers, body });
    if (response?.ok === true) {
      return { isDone: true, reason: null, isRetry };
    }
    if (response?.status === UNAUTHORIZED) {
      throw new SessionEndedError(`No session for ${path}`);
    }
    if (response !== null && REFUSALS.has(response.status)) {
      return { isDone: false, reason: await refusalIn(response), isRetry };
    }
  }
  throw new Error(`No answer from ${path}`);
}
