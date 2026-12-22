import { isOk, requestStatus } from "@/session/request";

const IDEMPOTENCY_KEY_HEADER = "idempotency-key";
const SERVER_ERROR = 500;
/** How long to wait before each retry of a request the server didn't answer. */
export const RETRY_WAITS_MS: ReadonlyArray<number> = [1000, 3000];

/*
 * Each says whether the wallet has the change. The table sends the wallet
 * itself, to every tab the player has open.
 */

export function requestMarker(): Promise<boolean> {
  return post("/api/wallet/markers");
}

export function requestRepayment(amountCents: number): Promise<boolean> {
  return post("/api/wallet/repayments", JSON.stringify({ amountCents }));
}

export function requestBankruptcy(): Promise<boolean> {
  return post("/api/wallet/bankruptcies");
}

/** Every try has the same key, so one that arrived without its answer coming back counts once. */
async function post(path: string, body?: string): Promise<boolean> {
  const headers = { [IDEMPOTENCY_KEY_HEADER]: crypto.randomUUID() };
  const send = () => requestStatus(path, { method: "POST", headers, body });
  let status = await send();
  for (const waitMs of RETRY_WAITS_MS) {
    if (status !== null && status < SERVER_ERROR) {
      break;
    }
    await new Promise((resolve) => {
      setTimeout(resolve, waitMs);
    });
    status = await send();
  }
  return isOk(status);
}
