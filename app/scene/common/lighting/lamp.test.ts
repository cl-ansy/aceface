import { expect, it } from "vitest";

import { ROOM } from "@/lib/room";
import { TABLE } from "@/lib/table";
import {
  LAMP_SIDES,
  LAMP_SPOTS,
  reflectedBrightness,
  REFLECTED_WIDTH,
  sideFeltLight,
} from "@/scene/common/lighting/lamp";
import type { LampSpot } from "@/scene/common/lighting/lamp";

const STEPS = 200;

/** What a point source puts on level felt at the table's middle, by the inverse square law. */
function onFelt([x, y, z]: LampSpot["position"], candela: number): number {
  const drop = y - TABLE.feltY;
  return (candela * drop) / Math.hypot(x, drop, z) ** 3;
}

function spotsLight(spots: ReadonlyArray<LampSpot>): number {
  return spots.reduce(
    (total, { position, candela }) => total + onFelt(position, candela),
    0,
  );
}

/** What the environment map's lamp puts there, as glowing strips that face down. */
function reflectedLight(): number {
  return LAMP_SIDES.reduce((total, side) => {
    const [x, y, z] = side.centre;
    const candela =
      (reflectedBrightness(side) * side.length * REFLECTED_WIDTH) / STEPS;
    return (
      total +
      Array.from({ length: STEPS }, (_, step) => {
        const offset = ((step + 0.5) / STEPS - 0.5) * side.length;
        const [atX, atZ] =
          side.along === "x" ? [x + offset, z] : [x, z + offset];
        const drop = y - TABLE.feltY;
        return onFelt(
          [atX, y, atZ],
          (candela * drop) / Math.hypot(atX, drop, atZ),
        );
      }).reduce((sum, light) => sum + light, 0)
    );
  }, 0);
}

const lampLight = LAMP_SIDES.reduce(
  (total, side) => total + sideFeltLight(side),
  0,
);

it("the spotlights and the reflections light the middle of the felt as the whole lamp does", () => {
  expect(spotsLight(LAMP_SPOTS) + reflectedLight()).toBeCloseTo(lampLight, 2);
});

it("the lamp's sides add up to what it's baked with", () => {
  expect(LAMP_SIDES.reduce((total, { watts }) => total + watts, 0)).toBeCloseTo(
    ROOM.lamp.watts,
  );
});
