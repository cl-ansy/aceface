// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { afterEach, expect, it } from "vitest";

import { AccountDialog } from "@/account/AccountDialog";
import { BAR_ID } from "@/lib/barFocus";
import { BankruptcyDialog } from "@/scene/common/hud/BankruptcyDialog";
import { accountAtom } from "@/state/accountAtoms";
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

/** The question, over a bar and beside the account's dialog, as a page has them. */
function ask(email: string | null): void {
  const store = createStore();
  store.set(accountAtom, {
    id: "player-1",
    email,
    name: "Guest 4821",
    canPickName: false,
  });
  store.set(bankruptcyQuestionAtom, true);
  render(
    <Provider store={store}>
      <section id={BAR_ID} tabIndex={-1} />
      <BankruptcyDialog />
      <AccountDialog />
    </Provider>,
  );
}

const SAVE_LINK = "Create an account instead";

it("tells a guest what saving the account does", () => {
  ask(null);

  expect(screen.getByRole("dialog").textContent).toContain(
    "once a day. Creating an account also clears it and gets you back to 1,000.",
  );
});

it("says nothing of saving to a saved player", () => {
  ask("ada@example.com");

  expect(screen.getByRole("dialog").textContent).not.toMatch(/creat/i);
});

it("gives way to the account's dialog", async () => {
  ask(null);

  await userEvent.click(screen.getByRole("button", { name: SAVE_LINK }));

  expect(await screen.findByLabelText("Email")).toBeTruthy();
  expect(screen.queryByText("Declare bankruptcy?")).toBeNull();
});

it("leaves the focus in the account's dialog", async () => {
  ask(null);

  await userEvent.click(screen.getByRole("button", { name: SAVE_LINK }));
  await screen.findByLabelText("Email");
  // Radix gives the closing dialog's focus back on a timer.
  await new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

  expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(
    true,
  );
});
