// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { afterEach, expect, it, vi } from "vitest";

import { TableDialog } from "@/scene/common/panels/TableDialog";
import { accountAtom } from "@/state/accountAtoms";
import { tableDialogAtom } from "@/state/tableAtoms";

import { API_PATHS } from "../../../../apiContract.ts";

const FIRST_LOAD_TIMEOUT_MS = 4000;
const NAME = "High rollers";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// Alone in its file, so no other test has loaded the dialog's chunk.
it("takes a lobby's name from the keyboard the first time it opens", async () => {
  const fetchStub = vi
    .fn<typeof fetch>()
    .mockResolvedValue(Response.json({ code: "ABC234" }, { status: 201 }));
  vi.stubGlobal("fetch", fetchStub);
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

  await userEvent.keyboard(`${NAME}{Enter}`);

  await vi.waitFor(() => expect(fetchStub).toHaveBeenCalledOnce());
  const [path, init] = fetchStub.mock.calls[0] ?? [];
  expect({ path, body: JSON.parse(String(init?.body)) }).toEqual({
    path: API_PATHS.lobbies,
    body: { name: NAME, games: ["blackjack"] },
  });
});
