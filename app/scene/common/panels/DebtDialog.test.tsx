// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, expect, it } from "vitest";

import { MARKER_CENTS } from "@aceface/engine";

import type { Wallet } from "@/connection/TableConnection";
import { MAIN_TABLE } from "@/connection/tablePath";
import { DebtDialog } from "@/scene/common/panels/DebtDialog";
import { debtDialogAtom } from "@/state/debt";
import { sitAtRoulette } from "@/state/testing/rouletteTable";
import { EMPTY_WALLET } from "@/state/testing/wallet";
import { walletAtom } from "@/state/wallet";

afterEach(cleanup);

/** What a screen reader hears of the open dialog after its title, for a player who owes a marker. */
function description(
  wallet: Partial<Wallet>,
  { isSeated = false } = {},
): string | null | undefined {
  const store = createStore();
  if (isSeated) {
    sitAtRoulette(store);
  }
  store.set(walletAtom, {
    ...EMPTY_WALLET,
    debtCents: MARKER_CENTS,
    ...wallet,
  });
  store.set(debtDialogAtom, true);
  render(
    <Provider store={store}>
      <DebtDialog />
    </Provider>,
  );
  const id = screen.getByRole("dialog").getAttribute("aria-describedby") ?? "";
  return document.getElementById(id)?.textContent;
}

const MARKER_LINE =
  "A marker adds the same to your credits and your debt, so your net worth doesn’t change.";

it("says to leave a roulette seat before you pay", () => {
  expect(description({ tableId: "roulette" }, { isSeated: true })).toBe(
    `Leave your seat to pay it back. ${MARKER_LINE}`,
  );
});

it("says what a marker does to your net worth when you can pay", () => {
  expect(description({ balanceCents: MARKER_CENTS, tableId: MAIN_TABLE })).toBe(
    MARKER_LINE,
  );
});
