// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { JoinTable } from "@/scene/common/panels/JoinTable";
import { tableSwitchAtom } from "@/state/switching";

const fetchStub = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchStub.mockReset();
  vi.stubGlobal("fetch", fetchStub);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Types into the code's field and sends it. */
async function join(typed: string): Promise<Store> {
  const store = createStore();
  render(
    <Provider store={store}>
      <JoinTable />
    </Provider>,
  );
  const user = userEvent.setup();
  await user.type(screen.getByRole("textbox", { name: "Code" }), typed);
  await user.click(screen.getByRole("button", { name: "Join" }));
  return store;
}

it("goes to the table of the code you type", async () => {
  fetchStub.mockResolvedValue(Response.json({ code: "ABC234" }));

  const store = await join(" abc234 ");

  await vi.waitFor(() =>
    expect(store.get(tableSwitchAtom)?.table).toBe("ABC234"),
  );
  expect(fetchStub.mock.calls[0]?.[0]).toBe("/api/tables?code=abc234");
});

it("says when no table has the code", async () => {
  fetchStub.mockResolvedValue(new Response(null, { status: 404 }));

  const store = await join("ZZZ999");

  expect(
    await screen.findByText("No table has that code. Check it and try again."),
  ).toBeDefined();
  expect(store.get(tableSwitchAtom)).toBeNull();
});

it("asks for a code when there's none typed", async () => {
  await join(" ");

  expect(await screen.findByText("Enter a table’s code")).toBeDefined();
  expect(fetchStub).not.toHaveBeenCalled();
});
