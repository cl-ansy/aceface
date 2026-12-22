import { isOk, requestStatus } from "@/session/request";

const IDEMPOTENCY_KEY_HEADER = "idempotency-key";
/**
 * The answers that say the wallet hasn't changed: the request was no good, or
 * the ledger has no entry for it. Any other failure can follow a try that did
 * go through.
 */
const REFUSALS: ReadonlySet<number | null> = new Set([400, 409]);
/** How long to wait before each retry of a request without an answer. */
export const RETRY_WAITS_MS: ReadonlyArray<number> = [1000, 3000];

/*
 * Each says whether the wallet has the change, and rejects when that isn't
 * known. The table sends the wallet itself, to every tab the player has open.
 */

export function requestMarker(): Promise<boolean> {
  return post("/api/wallet/markers", crypto.randomUUID());
}

export function requestRepayment(
  amountCents: number,
  key: string,
): Promise<boolean> {
  return post("/api/wallet/repayments", key, JSON.stringify({ amountCents }));
}

/** Has no key of its own: the server allows one a day. */
export function requestBankruptcy(): Promise<boolean> {
  return post("/api/wallet/bankruptcies", null);
}

/** Every try has the same key, so one that arrived without its answer coming back counts once. */
async function post(
  path: string,
  key: string | null,
  body?: string,
): Promise<boolean> {
  const headers = new Headers();
  if (key !== null) {
    headers.set(IDEMPOTENCY_KEY_HEADER, key);
  }
  const send = () => requestStatus(path, { method: "POST", headers, body });
  let status = await send();
  for (const waitMs of RETRY_WAITS_MS) {
    if (isOk(status) || REFUSALS.has(status)) {
      break;
    }
    await new Promise((resolve) => {
      setTimeout(resolve, waitMs);
    });
    status = await send();
  }
  if (isOk(status) || REFUSALS.has(status)) {
    return isOk(status);
  }
  throw new Error(`No answer from ${path}, only ${status}`);
}
