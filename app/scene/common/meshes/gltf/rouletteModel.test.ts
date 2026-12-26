import { Box3, Triangle, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import glbDataUrl from "/public/assets/models/Roulette.glb?inline";
import type { BallPathPoint } from "@/lib/rouletteTable";
import { ROULETTE_TABLE } from "@/lib/rouletteTable";
import { FELT_SHADOW_LIFT } from "@/scene/common/meshes/feltShadow";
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

const DEGREE = Math.PI / 180;
/** Samples of the ball's way past the deflectors. */
const RADIUS_STEPS = 5;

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

/** The ball's centre on its path, over the middle of the first pocket unless it's at another angle. */
function ballCentre(
  { radius, y }: BallPathPoint,
  angle = ROULETTE_TABLE.wheel.firstPocketAngle,
): Vector3 {
  const { x, z: axisZ } = ROULETTE_TABLE.wheel;
  return new Vector3(
    x + Math.sin(angle) * radius,
    y,
    axisZ + Math.cos(angle) * radius,
  );
}

/** The ball's centre from the wheel's origin, where its mesh stands. */
function fromWheel(centre: Vector3): Vector3 {
  const { x, y, z: axisZ } = ROULETTE_TABLE.wheel;
  return centre.sub(new Vector3(x, y, axisZ));
}

/** The least room between the ball and the bowl as it falls past the deflectors at this angle. Below nothing, they overlap. */
function deflectorGap(angle: number): number {
  const { ball: measures, deflectors } = ROULETTE_TABLE;
  const [groove, foot] = measures.path;
  const { minRadius, maxRadius } = deflectors;
  const gaps = Array.from({ length: RADIUS_STEPS + 1 }, (_, step) => {
    const radius = minRadius + ((maxRadius - minRadius) * step) / RADIUS_STEPS;
    const progress =
      (groove!.radius - radius) / (groove!.radius - foot!.radius);
    const y = groove!.y + (foot!.y - groove!.y) * progress;
    return distanceTo(bowlParts, ballCentre({ radius, y }, angle));
  });
  return Math.min(...gaps) - measures.radius;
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

  it("has the felt's top under the chips' shadows", () => {
    expect(felt.max.y).toBeLessThan(ROULETTE_TABLE.felt.y + FELT_SHADOW_LIFT);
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
    const centre = fromWheel(ballCentre(path.at(-1)!));
    const gap = distanceTo(wheelParts, centre) - radius;

    expect(Math.abs(gap)).toBeLessThan(TOLERANCE);
  });

  // Two deflectors side by side, since every other one is of another shape.
  it.each([
    { place: "in the middle of a gap", angle: 22.5 },
    { place: "5 degrees past one deflector", angle: 5 },
    { place: "5 degrees before the next", angle: 40 },
    { place: "5 degrees past the next", angle: 50 },
  ])("lets the ball fall $place", ({ angle }) => {
    expect(deflectorGap(angle * DEGREE)).toBeGreaterThan(-TOLERANCE);
  });

  it.each([0, 1])("stops the ball at deflector %i", (index) => {
    const { spacing } = ROULETTE_TABLE.deflectors;

    expect(deflectorGap(index * spacing)).toBeLessThan(-TOLERANCE);
  });

  it("lets the ball over a divider at the dividers' height", () => {
    const { path, dividerY, radius: ballRadius } = ROULETTE_TABLE.ball;
    const { pockets, firstPocketAngle } = ROULETTE_TABLE.wheel;
    const divider = firstPocketAngle + Math.PI / pockets.length;
    const radii = [path[2]!.radius, path[3]!.radius];
    const gaps = radii.map(
      (radius) =>
        distanceTo(
          wheelParts,
          fromWheel(ballCentre({ radius, y: dividerY }, divider)),
        ) - ballRadius,
    );

    expect(Math.min(...gaps)).toBeGreaterThan(-TOLERANCE);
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
