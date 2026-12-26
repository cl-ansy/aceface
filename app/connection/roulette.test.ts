import { expect, it } from "vitest";

import { POCKETS } from "@aceface/engine/roulette";

import { landingOn } from "@/connection/roulette";

it.each(["0", "00", "17"])(
  "draws %s every time when asked for it",
  (number) => {
    expect(POCKETS[landingOn(number)?.(POCKETS.length) ?? -1]).toBe(number);
  },
);

it.each([null, "", "37", "017", "red"])(
  "leaves the draw alone for %j, which isn't on the wheel",
  (number) => {
    expect(landingOn(number)).toBeUndefined();
  },
);
