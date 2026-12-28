import { describe, expect, it } from "vitest";
import { BoxGeometry, Mesh } from "three";

import { outlineGeometry } from "@/scene/dev/looks/outlineGeometry";

const WIDTH = 0.1;
const BOX_CORNERS = 8;

/** The places an outline's points are at, without repeats. */
function corners(mesh: Mesh): ReadonlyArray<string> {
  const positions = outlineGeometry(mesh, WIDTH).getAttribute("position");
  const points = Array.from({ length: positions.count }, (_, index) =>
    [positions.getX(index), positions.getY(index), positions.getZ(index)]
      .map((value) => value.toFixed(4))
      .join(","),
  );
  return [...new Set(points)];
}

/** How far a one-unit cube's corner is pushed out, in the cube's own units. */
function cornerPush(mesh: Mesh): number {
  const positions = outlineGeometry(mesh, WIDTH).getAttribute("position");
  const cornerDistance = Math.hypot(0.5, 0.5, 0.5);
  return (
    Math.hypot(positions.getX(0), positions.getY(0), positions.getZ(0)) -
    cornerDistance
  );
}

describe("outlineGeometry", () => {
  it("keeps a hard-edged box's corners closed", () => {
    expect(corners(new Mesh(new BoxGeometry()))).toHaveLength(BOX_CORNERS);
  });

  it("pushes a point out by the width", () => {
    expect(cornerPush(new Mesh(new BoxGeometry()))).toBeCloseTo(WIDTH);
  });

  it("measures the width in the scene's units on a scaled mesh", () => {
    const mesh = new Mesh(new BoxGeometry());
    mesh.scale.setScalar(2);

    expect(cornerPush(mesh)).toBeCloseTo(WIDTH / 2);
  });

  it("leaves the mesh's own geometry as it was", () => {
    const mesh = new Mesh(new BoxGeometry());
    const before = [...mesh.geometry.getAttribute("position").array];

    outlineGeometry(mesh, WIDTH);

    expect([...mesh.geometry.getAttribute("position").array]).toEqual(before);
  });

  it("has an index of its own, which it can dispose", () => {
    const mesh = new Mesh(new BoxGeometry());

    expect(outlineGeometry(mesh, WIDTH).getIndex()).not.toBe(
      mesh.geometry.getIndex(),
    );
  });
});
