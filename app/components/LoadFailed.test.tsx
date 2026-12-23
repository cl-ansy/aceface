import { expect, it } from "vitest";

import { LoadFailed, orLoadFailed } from "@/components/LoadFailed";

const Form = () => null;

it("loads the chunk", async () => {
  const { default: loaded } = await orLoadFailed(async () => ({
    default: Form,
  }))();

  expect(loaded).toBe(Form);
});

it("says so instead of failing the table when the chunk is gone", async () => {
  const { default: loaded } = await orLoadFailed(() =>
    Promise.reject<{ default: typeof Form }>(
      new TypeError("Failed to fetch dynamically imported module"),
    ),
  )();

  expect(loaded).toBe(LoadFailed);
});
