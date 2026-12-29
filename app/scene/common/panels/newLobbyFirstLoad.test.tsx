// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, expect, it } from "vitest";

import { TableDialog } from "@/scene/common/panels/TableDialog";
import { accountAtom } from "@/state/accountAtoms";
import { tableDialogAtom } from "@/state/tableAtoms";

const FIRST_LOAD_TIMEOUT_MS = 4000;

afterEach(cleanup);

// Alone in its file, so no other test has loaded the dialog's chunk.
it("keeps the focus on the sheet the first time it opens", async () => {
  const store = createStore();
  store.set(accountAtom, {
    id: "player-1",
    email: "ada@example.com",
    name: "Ada",
    canPickName: false,
  });
  store.set(tableDialogAtom, "new");
  render(
    <Provider store={store}>
      <TableDialog />
    </Provider>,
  );
  await screen.findByLabelText(
    "Name (optional)",
    {},
    { timeout: FIRST_LOAD_TIMEOUT_MS },
  );

  expect(document.activeElement).toBe(screen.getByRole("dialog"));
});
