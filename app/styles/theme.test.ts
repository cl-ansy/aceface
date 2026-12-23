import { describe, expect, it } from "vitest";

import { FLOOR_COLOR, ROOM_COLOR } from "@/scene/common/meshes/Floor";
import {
  contrastRatio,
  CONTRAST_PAIRS,
  NON_TEXT_RATIO,
} from "@/styles/contrast";
import globalsCss from "@/styles/globals.css?raw";

function color(name: string): string {
  const value = new RegExp(`--color-${name}: (#[0-9a-f]{6});`)
    .exec(globalsCss)
    ?.at(1);
  if (value === undefined) {
    throw new Error(`No --color-${name}`);
  }
  return value;
}

it.each(CONTRAST_PAIRS)(
  "draws $foreground on $background at $minimum:1 or more",
  ({ foreground, background, minimum }) => {
    expect(
      contrastRatio(color(foreground), color(background)),
    ).toBeGreaterThanOrEqual(minimum);
  },
);

describe.each([
  { surface: "floor", background: FLOOR_COLOR },
  { surface: "room", background: ROOM_COLOR },
])("over the $surface", ({ background }) => {
  it.each(["text", "accent"])("draws the wordmark's %s clear of it", (name) => {
    expect(contrastRatio(color(name), background)).toBeGreaterThanOrEqual(
      NON_TEXT_RATIO,
    );
  });
});
