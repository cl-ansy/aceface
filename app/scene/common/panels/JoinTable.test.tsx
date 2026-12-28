// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { JoinTable } from "@/scene/common/panels/JoinTable";
import { JOIN_FAILURE_TEXT } from "@/scene/common/panels/tableText";

const fetchStub = vi.fn<typeof fetch>();
const assign = vi.fn<(url: string) => void>();

beforeEach(() => {
  fetchStub.mockReset();
  assign.mockReset();
  vi.stubGlobal("fetch", fetchStub);
  vi.stubGlobal("location", { assign });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Types into the code's field and sends it. */
async function join(typed: string): Promise<void> {
  render(
    <Provider store={createStore()}>
      <JoinTable />
    </Provider>,
  );
  const user = userEvent.setup();
  await user.type(screen.getByRole("textbox", { name: "Code" }), typed);
  await user.click(screen.getByRole("button", { name: "Join" }));
}

it("goes to the table of the code you type", async () => {
  fetchStub.mockResolvedValue(Response.json({ code: "ABC234" }));

  await join(" abc234 ");

  await vi.waitFor(() => expect(assign).toHaveBeenCalledWith("/t/ABC234"));
  expect(fetchStub.mock.calls[0]?.[0]).toBe("/api/tables?code=abc234");
});

it("says when no table has the code", async () => {
  fetchStub.mockResolvedValue(new Response(null, { status: 404 }));

  await join("ZZZ999");

  expect(await screen.findByText(JOIN_FAILURE_TEXT.missing)).toBeDefined();
  expect(assign).not.toHaveBeenCalled();
});

it("asks for a code when there's none typed", async () => {
  await join(" ");

  expect(await screen.findByText("Enter a table’s code")).toBeDefined();
  expect(fetchStub).not.toHaveBeenCalled();
});
