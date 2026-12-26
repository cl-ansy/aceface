import { Box3, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import glbDataUrl from "/public/assets/models/Roulette.glb?inline";
import { ROULETTE_TABLE } from "@/lib/rouletteTable";
import {
  ROULETTE_BALL_MESH,
  ROULETTE_MESHES,
  ROULETTE_WHEEL_MESH,
} from "@/scene/common/meshes/gltf/rouletteModel";
import {
  readGlbJson,
  readModelParts,
} from "@/scene/common/meshes/gltf/testing";

// The measures are rounded to thousandths, and meshopt quantizes the points
// by about as much again.
const TOLERANCE = 0.002;

const nodesSchema = z.object({
  nodes: z.array(z.object({ name: z.string(), mesh: z.number().optional() })),
});

async function meshBounds(name: string): Promise<Box3> {
  const parts = await readModelParts(glbDataUrl, name);
  return new Box3().setFromPoints(parts.flatMap(({ points }) => points));
}

// Decoded once each, since the whole GLB is read for every mesh.
const felt = await meshBounds("RouletteFelt");
const wheel = await meshBounds(ROULETTE_WHEEL_MESH);
const ball = await meshBounds(ROULETTE_BALL_MESH);

describe("Roulette.glb", () => {
  it("has a mesh node for exactly the meshes the scene uses", () => {
    const meshNodes = readGlbJson(glbDataUrl, nodesSchema)
      .nodes.filter((node) => node.mesh !== undefined)
      .map((node) => node.name);

    expect(meshNodes.toSorted()).toEqual([...ROULETTE_MESHES].toSorted());
  });

  it("has the felt's top at the table's felt height", () => {
    expect(Math.abs(felt.max.y - ROULETTE_TABLE.felt.y)).toBeLessThan(
      TOLERANCE,
    );
  });

  it("has a ball as high as the measured radius", () => {
    const { y: height } = ball.getSize(new Vector3());

    expect(Math.abs(height / 2 - ROULETTE_TABLE.ball.radius)).toBeLessThan(
      TOLERANCE,
    );
  });

  it("has a ball centred on its origin", () => {
    expect(ball.getCenter(new Vector3()).length()).toBeLessThan(TOLERANCE);
  });

  it("has a wheel centred on its axis", () => {
    const centre = wheel.getCenter(new Vector3());

    expect(Math.hypot(centre.x, centre.z)).toBeLessThan(TOLERANCE);
  });

  it("has a wheel standing on its origin", () => {
    expect(Math.abs(wheel.min.y)).toBeLessThan(TOLERANCE);
  });
});
