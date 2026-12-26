// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { afterEach, expect, it, vi } from "vitest";

import { StoppedNotice } from "@/scene/common/hud/StoppedNotice";
import { connectionStatusAtom } from "@/state/table";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("leads from a missing table to the main table's address", async () => {
  const assign = vi.fn<(url: string) => void>();
  vi.stubGlobal("location", { assign });
  const store = createStore();
  store.set(connectionStatusAtom, "tableMissing");
  render(
    <Provider store={store}>
      <StoppedNotice stopped="tableMissing" sideActions={[]} />
    </Provider>,
  );

  await userEvent.click(
    screen.getByRole("button", { name: "Blackjack table" }),
  );

  expect(assign).toHaveBeenCalledWith("/t/blackjack");
});
