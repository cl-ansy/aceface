// @vitest-environment happy-dom
import type { ComponentType } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { afterEach, describe, expect, it } from "vitest";

import TableCorner from "@/scene/blackjack/panels/TableCorner";
import { RouletteCorner } from "@/scene/roulette/hud/RouletteCorner";

afterEach(cleanup);

function shown(Corner: ComponentType) {
  render(
    <Provider store={createStore()}>
      <Corner />
    </Provider>,
  );
  return {
    user: userEvent.setup(),
    button: screen.getByRole("button", { name: "Stats" }),
  };
}

describe.each([
  ["blackjack", TableCorner],
  ["roulette", RouletteCorner],
])("the Stats button at %s", (_, Corner) => {
  it("opens your stats", async () => {
    const { user, button } = shown(Corner);

    await user.click(button);

    expect(await screen.findByRole("dialog", { name: "Stats" })).toBeDefined();
  });

  it("has focus again once they close", async () => {
    const { user, button } = shown(Corner);
    await user.click(button);
    await screen.findByRole("dialog");

    await user.keyboard("{Escape}");

    await expect.poll(() => document.activeElement).toBe(button);
  });
});
