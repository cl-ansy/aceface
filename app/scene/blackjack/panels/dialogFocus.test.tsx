// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { afterEach, expect, it } from "vitest";

import { viewFor } from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import RulesDialog from "@/scene/blackjack/panels/RulesDialog";
import { TableDialog } from "@/scene/common/panels/TableDialog";
import { accountAtom } from "@/state/accountAtoms";
import { tableViewAtom } from "@/state/blackjackAtoms";
import { rulesDialogAtom } from "@/state/rulesDialogAtom";
import { tableDialogAtom } from "@/state/tableAtoms";

afterEach(cleanup);

it.each<[string, ReactNode, (store: Store) => void]>([
  [
    "the rules",
    <RulesDialog key="rules" />,
    (store) => store.set(rulesDialogAtom, "rules"),
  ],
  [
    "a table dialog",
    <TableDialog key="table" />,
    (store) => store.set(tableDialogAtom, "new"),
  ],
])("gives focus back to what opened %s", async (_, dialog, open) => {
  const store = createStore();
  store.set(tableViewAtom, viewFor(seatedTable([]), []));
  render(
    <Provider store={store}>
      <button type="button">Opener</button>
      {dialog}
    </Provider>,
  );
  const opener = screen.getByRole("button", { name: "Opener" });
  opener.focus();
  act(() => open(store));
  await screen.findByRole("dialog");

  await userEvent.keyboard("{Escape}");

  await expect.poll(() => document.activeElement).toBe(opener);
});

it("gives focus back to what opened a dialog last", async () => {
  const store = createStore();
  store.set(tableViewAtom, viewFor(seatedTable([]), []));
  store.set(accountAtom, {
    id: "player-1",
    email: "ada@example.com",
    name: "Ada",
    canPickName: false,
  });
  const openNewLobby = () => store.set(tableDialogAtom, "new");
  render(
    <Provider store={store}>
      <button type="button" onClick={openNewLobby}>
        First
      </button>
      <button type="button" onClick={openNewLobby}>
        Second
      </button>
      <TableDialog />
    </Provider>,
  );
  await userEvent.click(screen.getByRole("button", { name: "First" }));
  await screen.findByLabelText("Name (optional)");
  await userEvent.keyboard("{Escape}");
  const second = screen.getByRole("button", { name: "Second" });
  await userEvent.click(second);
  await screen.findByLabelText("Name (optional)");

  await userEvent.keyboard("{Escape}");

  await expect.poll(() => document.activeElement).toBe(second);
});
