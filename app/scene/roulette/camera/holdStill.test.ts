import { expect, it } from "vitest";

import { holdStill } from "@/scene/roulette/camera/holdStill";
import {
  clock,
  LANDED_FRAMES,
  LAYOUT,
  PARTWAY_FRAMES,
  returning,
  installCameraControls,
} from "@/scene/roulette/camera/testing";

installCameraControls();

it("stops the camera where it is", () => {
  const { camera, controls, play } = returning(PARTWAY_FRAMES);
  const stoppedAt = camera.position.clone();

  holdStill(controls, clock);
  play(PARTWAY_FRAMES);

  expect(camera.position.distanceTo(stoppedAt)).toBeCloseTo(0);
});

it("sends the camera on to where it was going", () => {
  const { camera, controls, play } = returning(PARTWAY_FRAMES);

  holdStill(controls, clock)?.();
  play(LANDED_FRAMES);

  expect(camera.position.distanceTo(LAYOUT.position)).toBeCloseTo(0, 1);
});

it("leaves a camera that isn't moving alone", () => {
  const { controls } = returning(LANDED_FRAMES);

  expect(holdStill(controls, clock)).toBeNull();
});
