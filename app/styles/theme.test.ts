import { expect, it } from "vitest";

import { FLOOR_COLOR } from "@/scene/common/meshes/Floor";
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

it.each(["text", "accent"])(
  "draws the wordmark's %s clear of the room",
  (name) => {
    expect(contrastRatio(color(name), FLOOR_COLOR)).toBeGreaterThanOrEqual(
      NON_TEXT_RATIO,
    );
  },
);
