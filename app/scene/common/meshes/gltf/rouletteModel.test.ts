import { Box3, Triangle, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import glbDataUrl from "/public/assets/models/Roulette.glb?inline";
import type { BallPathPoint } from "@/lib/rouletteTable";
import { ROULETTE_TABLE } from "@/lib/rouletteTable";
import {
  ROULETTE_BALL_MESH,
  ROULETTE_BOWL_MESH,
  ROULETTE_MESHES,
  ROULETTE_WHEEL_MESH,
} from "@/scene/common/meshes/gltf/rouletteModel";
import type { ModelPart } from "@/scene/common/meshes/gltf/testing";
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

function boundsOf(parts: ReadonlyArray<ModelPart>): Box3 {
  return new Box3().setFromPoints(parts.flatMap(({ points }) => points));
}

/** The felt's flat top, without the edge it rolls down over. */
function flatTop(parts: ReadonlyArray<ModelPart>): Box3 {
  const top = boundsOf(parts).max.y;
  return new Box3().setFromPoints(
    parts.flatMap(({ points }) =>
      points.filter(({ y }) => y > top - TOLERANCE),
    ),
  );
}

function distanceTo(parts: ReadonlyArray<ModelPart>, point: Vector3): number {
  const nearest = new Vector3();
  return Math.min(
    ...parts.flatMap(({ triangles }) =>
      triangles.map((corners) =>
        new Triangle(...corners)
          .closestPointToPoint(point, nearest)
          .distanceTo(point),
      ),
    ),
  );
}

/** The ball's centre on its path, over the middle of the first pocket. */
function ballCentre({ radius, y }: BallPathPoint): Vector3 {
  const { x, z: axisZ, firstPocketAngle } = ROULETTE_TABLE.wheel;
  return new Vector3(
    x + Math.sin(firstPocketAngle) * radius,
    y,
    axisZ + Math.cos(firstPocketAngle) * radius,
  );
}

// Decoded once each, since the whole GLB is read for every mesh.
const feltParts = await readModelParts(glbDataUrl, "RouletteFelt");
const bowlParts = await readModelParts(glbDataUrl, ROULETTE_BOWL_MESH);
const wheelParts = await readModelParts(glbDataUrl, ROULETTE_WHEEL_MESH);
const felt = boundsOf(feltParts);
const bowl = boundsOf(bowlParts);
const wheel = boundsOf(wheelParts);
const ball = boundsOf(await readModelParts(glbDataUrl, ROULETTE_BALL_MESH));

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

  it("has the felt's flat top fill the table's felt bounds", () => {
    const { min, max } = flatTop(feltParts);
    const { minX, maxX, minZ, maxZ } = ROULETTE_TABLE.felt;
    const gaps = [min.x - minX, max.x - maxX, min.z - minZ, max.z - maxZ];

    expect(Math.max(...gaps.map(Math.abs))).toBeLessThan(TOLERANCE);
  });

  it("has its bowl centred on the wheel's axis", () => {
    const centre = bowl.getCenter(new Vector3());
    const { x, z: axisZ } = ROULETTE_TABLE.wheel;

    expect(Math.hypot(centre.x - x, centre.z - axisZ)).toBeLessThan(TOLERANCE);
  });

  it("starts the ball's path touching the bowl", () => {
    const { path, radius } = ROULETTE_TABLE.ball;
    const gap = distanceTo(bowlParts, ballCentre(path[0]!)) - radius;

    expect(Math.abs(gap)).toBeLessThan(TOLERANCE);
  });

  it("ends the ball's path touching the wheel", () => {
    const { path, radius } = ROULETTE_TABLE.ball;
    const { x, y, z: axisZ } = ROULETTE_TABLE.wheel;
    const fromWheel = ballCentre(path.at(-1)!).sub(new Vector3(x, y, axisZ));
    const gap = distanceTo(wheelParts, fromWheel) - radius;

    expect(Math.abs(gap)).toBeLessThan(TOLERANCE);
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
