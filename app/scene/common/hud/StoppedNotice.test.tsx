// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { afterEach, expect, it } from "vitest";

import { StoppedNotice } from "@/scene/common/hud/StoppedNotice";
import { tableSwitchAtom } from "@/state/switching";
import { connectionStatusAtom, stoppedStatusAtom } from "@/state/table";

afterEach(() => {
  cleanup();
});

it("leads from a missing table to the main table", async () => {
  const store = createStore();
  store.set(connectionStatusAtom, "tableMissing");
  store.set(stoppedStatusAtom, "tableMissing");
  render(
    <Provider store={store}>
      <StoppedNotice stopped="tableMissing" sideActions={[]} />
    </Provider>,
  );

  await userEvent.click(
    screen.getByRole("button", { name: "Blackjack table" }),
  );

  expect(store.get(tableSwitchAtom)?.table).toBe("main");
});
