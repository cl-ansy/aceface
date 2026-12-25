// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, expect, it } from "vitest";

import { BankruptcyDialog } from "@/scene/blackjack/bar/BankruptcyDialog";
import {
  bankruptcyQuestionAtom,
  bankruptcyStatusAtom,
} from "@/state/blackjackAtoms";

afterEach(cleanup);

it("says to check your balance when it was refused", () => {
  const store = createStore();
  store.set(bankruptcyQuestionAtom, true);
  store.set(bankruptcyStatusAtom, "refused");

  render(
    <Provider store={store}>
      <BankruptcyDialog />
    </Provider>,
  );

  expect(screen.getByRole("alert").textContent).toBe(
    "That didn’t go through. Check your balance and try again.",
  );
});
