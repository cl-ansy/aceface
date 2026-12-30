// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, expect, it } from "vitest";

import DevPanel from "@/dev/DevPanel";
import { devPanelOpenAtom } from "@/dev/devPanelAtom";
import { lampBrightnessAtom } from "@/scene/common/lighting/lampLevel";

let store = createStore();

beforeEach(() => {
  store = createStore();
  store.set(devPanelOpenAtom, true);
  render(
    <Provider store={store}>
      <DevPanel />
    </Provider>,
  );
});

afterEach(cleanup);

function turnLampsTo(value: string): void {
  fireEvent.change(screen.getByRole("slider", { name: "Lamp brightness" }), {
    target: { value },
  });
}

it("stays open on the replay page", () => {
  const link = screen.getByRole<HTMLAnchorElement>("link", { name: "Replay" });

  expect([...new URL(link.href).searchParams.keys()]).toEqual([
    "replay",
    "dev",
  ]);
});

it("turns the lamps up and down", () => {
  turnLampsTo("2");

  expect(store.get(lampBrightnessAtom)).toBe(2);
});

it("says how bright the lamps are", () => {
  turnLampsTo("0.5");

  expect(screen.queryByText("0.50")).not.toBeNull();
});

it("puts the lamps back to how they're designed", () => {
  turnLampsTo("2");

  fireEvent.click(screen.getByRole("button", { name: "Reset lamps" }));

  expect(store.get(lampBrightnessAtom)).toBe(1);
});
