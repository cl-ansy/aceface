import {
  createTableRules,
  MARKER_CENTS,
  openTable,
  viewFor,
} from "@aceface/engine/blackjack";
import { exports } from "cloudflare:workers";
import { createStore } from "jotai";
import { afterEach, expect, test, vi } from "vitest";

import { fakeConnection } from "@/connection/testing/fakeConnection";
import { requestMarker, RETRY_WAITS_MS } from "@/session/walletRequests";
import { takeMarkerAtom } from "@/state/debt";
import { ANSWER_TIMEOUT_MS } from "@/state/sending";
import { connectionAtom, connectionStatusAtom } from "@/state/table";
import { displayedViewAtom, tableViewAtom } from "@/state/tableViews";
import { EMPTY_WALLET } from "@/state/testing/wallet";
import { walletAtom } from "@/state/wallet";

import { IDEMPOTENCY_KEY_HEADER } from "../apiContract.ts";
import { openWallet, readWallet } from "./money.ts";
import { withClient } from "./postgres.ts";
import { createGuest, ORIGIN, stubTurnstile } from "./testing/guest.ts";
import type { Guest } from "./testing/guest.ts";
import { changeBalance } from "./testing/ledger.ts";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function brokeGuest(): Promise<Guest> {
  stubTurnstile(true);
  const guest = await createGuest();
  const { balanceCents } = await withClient((client) =>
    openWallet(client, guest.id),
  );
  await changeBalance(guest.id, -balanceCents);
  return guest;
}

/** Sends the page's requests to the Worker as this guest, all but the first, which hangs until it times out. */
function connectToWorker({ cookie }: Guest) {
  const keys: Array<string | null> = [];
  const answers: Array<unknown> = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const headers = new Headers(init?.headers);
    keys.push(headers.get(IDEMPOTENCY_KEY_HEADER));
    if (keys.length === 1) {
      await new Promise((resolve) => {
        setTimeout(resolve, ANSWER_TIMEOUT_MS);
      });
      throw new Error("Timed out");
    }
    headers.set("cookie", cookie);
    headers.set("origin", ORIGIN);
    const response = await exports.default.fetch(
      new URL(String(input), ORIGIN),
      { method: init?.method, headers },
    );
    answers.push(await response.clone().json());
    return response;
  });
  return { keys, answers };
}

/** A page that's online and broke, with no seat. */
function brokePage() {
  const requests: Array<Promise<boolean>> = [];
  const { connection } = fakeConnection();
  connection.takeMarker = (key) => {
    const request = requestMarker(key);
    requests.push(request);
    return request;
  };
  const view = viewFor(
    openTable(createTableRules(), 0, (cards) => cards),
    [],
  );
  const store = createStore();
  store.set(connectionAtom, connection);
  store.set(connectionStatusAtom, "online");
  store.set(tableViewAtom, view);
  store.set(displayedViewAtom, view);
  store.set(walletAtom, {
    ...EMPTY_WALLET,
    balanceCents: 0,
  });
  return { press: () => store.set(takeMarkerAtom), requests };
}

test("a marker asked for again before its first request settles is lent once", async () => {
  const guest = await brokeGuest();
  const { keys, answers } = connectToWorker(guest);
  const { press, requests } = brokePage();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

  press();
  await vi.advanceTimersByTimeAsync(ANSWER_TIMEOUT_MS);
  press();
  await requests[1];
  await changeBalance(guest.id, -MARKER_CENTS);
  await vi.advanceTimersByTimeAsync(RETRY_WAITS_MS[0] ?? 0);
  await requests[0];

  expect({
    answers,
    keys,
    wallet: await withClient((client) => readWallet(client, guest.id)),
  }).toMatchObject({
    answers: [{ applied: true }, { applied: false }],
    keys: [keys[0], keys[0], keys[0]],
    wallet: { balanceCents: 0, debtCents: MARKER_CENTS },
  });
});
