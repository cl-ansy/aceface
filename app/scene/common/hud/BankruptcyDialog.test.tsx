// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AccountDialog } from "@/account/AccountDialog";
import { BAR_ID } from "@/lib/barFocus";
import { BankruptcyDialog } from "@/scene/common/hud/BankruptcyDialog";
import { accountAtom } from "@/state/accountAtoms";
import {
  bankruptcyQuestionAtom,
  bankruptcyStatusAtom,
} from "@/state/blackjackAtoms";
import {
  DEBT_CENTS,
  fakeClock,
  sharedTable,
} from "@/state/testing/sharedTable";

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
    "Creating an account also clears the debt and gets you back to 1,000.",
  );
});

it.each([
  ["a guest", null],
  ["a saved player", "ada@example.com"],
])("tells %s what happens to their net worth, peak and stats", (_, email) => {
  ask(email);

  expect(screen.getByRole("dialog").textContent).toContain(
    "Clears your debt and starts you again with 1,000 credits, which becomes your net worth. Your peak and your stats stay. Once a day.",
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

/** The question to a broke player with a debt, whose bankruptcy gets this answer. */
function askedWhileBroke(answer: Promise<boolean>) {
  const { store, connection, report } = sharedTable({ seats: [], you: null });
  report(0, { debtCents: DEBT_CENTS });
  store.set(bankruptcyQuestionAtom, true);
  const declareBankruptcy = vi
    .spyOn(connection, "declareBankruptcy")
    .mockReturnValue(answer);
  render(
    <Provider store={store}>
      <BankruptcyDialog />
    </Provider>,
  );
  return declareBankruptcy;
}

async function press(name: string): Promise<void> {
  fireEvent.click(screen.getByRole("button", { name }));
  await act(() => vi.advanceTimersByTimeAsync(0));
}

describe("the question's keys", () => {
  fakeClock();

  it("declare bankruptcy, which closes it on a yes", async () => {
    const declareBankruptcy = askedWhileBroke(Promise.resolve(true));

    await press("Declare");

    expect(declareBankruptcy).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("try again when there was no answer", async () => {
    const declareBankruptcy = askedWhileBroke(
      Promise.reject(new Error("No answer")),
    );
    await press("Declare");

    await press("Try again");

    expect(declareBankruptcy).toHaveBeenCalledTimes(2);
  });

  it("declare nothing on Not now", async () => {
    const declareBankruptcy = askedWhileBroke(Promise.resolve(true));

    await press("Not now");

    expect(declareBankruptcy).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
