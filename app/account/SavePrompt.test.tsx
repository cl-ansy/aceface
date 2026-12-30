// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, expect, it } from "vitest";

import { publicView, viewFor } from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import { SavePrompt } from "@/account/SavePrompt";
import { accountAtom } from "@/state/accountAtoms";
import {
  connectionStatusAtom,
  displayedViewAtom,
  tableViewAtom,
  walletAtom,
} from "@/state/blackjackAtoms";
import { EMPTY_WALLET } from "@/state/testing/wallet";

afterEach(cleanup);

function promptText(balanceCents: number, debtCents: number): string {
  const view = viewFor(seatedTable([]), []);
  const store = createStore();
  store.set(accountAtom, {
    id: "guest-1",
    email: null,
    name: "Guest 4821",
    canPickName: false,
  });
  store.set(connectionStatusAtom, "online");
  store.set(tableViewAtom, view);
  store.set(displayedViewAtom, publicView(view));
  store.set(walletAtom, {
    ...EMPTY_WALLET,
    balanceCents,
    debtCents,
  });
  render(
    <Provider store={store}>
      <SavePrompt />
    </Provider>,
  );
  return screen.getByText(/^You have/).textContent;
}

it("names what you'd keep", () => {
  expect(promptText(164_000, 0)).toBe(
    "You have 1,640 credits. Create an account to keep them.",
  );
});

it("says that saving clears a debt", () => {
  expect(promptText(264_000, 100_000)).toBe(
    "You have 2,640 credits. Create an account to keep them and clear your debt.",
  );
});
