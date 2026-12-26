// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { afterEach, expect, it, vi } from "vitest";

import { NewTable } from "@/scene/common/panels/NewTable";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("asks for a table of the game that's picked", async () => {
  const fetchStub = vi
    .fn<typeof fetch>()
    .mockResolvedValue(Response.json({ code: "RABC234" }, { status: 201 }));
  vi.stubGlobal("fetch", fetchStub);
  render(
    <Provider store={createStore()}>
      <NewTable />
    </Provider>,
  );

  await userEvent.click(screen.getByRole("radio", { name: "Roulette" }));
  await userEvent.click(screen.getByRole("button", { name: "Make table" }));

  await vi.waitFor(() => expect(fetchStub).toHaveBeenCalledOnce());
  expect(fetchStub.mock.calls[0]?.[1]?.body).toBe(
    '{"name":null,"game":"roulette"}',
  );
});
