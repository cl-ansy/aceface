import { expect, it } from "vitest";

import { levelAt } from "@/scene/common/lighting/lampLevel";

it.each([
  { where: "in the lobby", near: 0, level: 2.1 },
  { where: "halfway to a table", near: 0.5, level: 1.55 },
  { where: "at a seat", near: 1, level: 1 },
])("the lamps are $level times a seat's light $where", ({ near, level }) => {
  expect(levelAt(1, near)).toBeCloseTo(level);
});

it("the Dev panel's brightness multiplies the lamps' level", () => {
  expect(levelAt(0.5, 1)).toBe(0.5);
});
