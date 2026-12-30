// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { PerspectiveCamera } from "three";
import { afterAll, afterEach, expect, it, vi } from "vitest";

import ViewSwitch from "@/scene/roulette/hud/ViewSwitch";
import { isWheelInViewAtom } from "@/state/rouletteAtoms";

vi.hoisted(() => vi.resetModules());
vi.mock("@/scene/ui", () => ({
  ui: { In: ({ children }: { children: ReactNode }) => children },
}));
vi.mock("@react-three/fiber", () => ({
  useFrame: () => undefined,
  useThree: () => () => ({
    camera: new PerspectiveCamera(),
    size: { width: 1440, height: 900 },
  }),
}));

afterEach(cleanup);
afterAll(() => vi.resetModules());

function shown() {
  const store = createStore();
  render(
    <Provider store={store}>
      <ViewSwitch />
    </Provider>,
  );
  return { store, user: userEvent.setup() };
}

it("offers the wheel while the layout is in view", () => {
  shown();

  expect(
    screen.getByRole("button", { name: "Look at the wheel" }).textContent,
  ).toContain("Wheel");
});

it("offers the layout once it has gone to the wheel", async () => {
  const { user } = shown();

  await user.click(screen.getByRole("button"));

  expect(
    screen.getByRole("button", { name: "Look at the layout" }).textContent,
  ).toContain("Layout");
});

it("goes to the wheel", async () => {
  const { store, user } = shown();

  await user.click(screen.getByRole("button"));

  expect(store.get(isWheelInViewAtom)).toBe(true);
});

it("keeps the keyboard's focus as it switches", async () => {
  const { user } = shown();
  await user.tab();

  await user.keyboard("{Enter}");

  expect(document.activeElement).toBe(
    screen.getByRole("button", { name: "Look at the layout" }),
  );
});
