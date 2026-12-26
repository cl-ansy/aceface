// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, expect, it } from "vitest";

import { MARKER_CENTS } from "@aceface/engine";

import { DebtDialog } from "@/scene/common/panels/DebtDialog";
import { debtDialogAtom } from "@/state/debt";
import { sitAtRoulette } from "@/state/testing/rouletteTable";
import { walletAtom } from "@/state/wallet";

afterEach(cleanup);

it("says to leave a roulette seat before you pay", () => {
  const store = createStore();
  sitAtRoulette(store);
  store.set(walletAtom, {
    balanceCents: 0,
    debtCents: MARKER_CENTS,
    isBankruptToday: false,
    tableId: "roulette",
  });
  store.set(debtDialogAtom, true);

  render(
    <Provider store={store}>
      <DebtDialog />
    </Provider>,
  );

  expect(screen.getByRole("dialog").textContent).toContain(
    "Leave your seat to pay it back.",
  );
});
