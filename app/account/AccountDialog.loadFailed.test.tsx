// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { afterAll, afterEach, expect, it, vi } from "vitest";

import { AccountDialog } from "@/account/AccountDialog";
import { accountDialogAtom } from "@/state/accountAtoms";

vi.hoisted(() => vi.resetModules());
vi.mock("@/account/AccountScreens", () => {
  throw new TypeError("Failed to fetch dynamically imported module");
});

afterAll(() => vi.resetModules());

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("offers a refresh when the screens don't load", async () => {
  const reload = vi.spyOn(location, "reload").mockReturnValue();
  const store = createStore();
  store.set(accountDialogAtom, true);
  render(
    <Provider store={store}>
      <AccountDialog />
    </Provider>,
  );

  await userEvent.click(await screen.findByRole("button", { name: "Refresh" }));

  expect(reload).toHaveBeenCalledOnce();
});
