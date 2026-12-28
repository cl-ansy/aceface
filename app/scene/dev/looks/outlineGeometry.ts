import type { Mesh } from "three";
import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";

// Finer than any gap between two of the models' parts, in a mesh's own units.
const POINTS_PER_UNIT = 1e4;

function pointKey(point: Vector3): string {
  return point
    .toArray()
    .map((value) => Math.round(value * POINTS_PER_UNIT))
    .join(",");
}

/**
 * A mesh's surface pushed out by `width`, in the scene's units, to draw from
 * the inside as its outline. Points in one place move together, along the
 * mean of their normals, or the hull would split at every hard edge.
 */
export function outlineGeometry(mesh: Mesh, width: number): BufferGeometry {
  const { geometry } = mesh;
  const positions = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  const indices = Array.from({ length: positions.count }, (_, index) => index);
  const points = indices.map((index) =>
    new Vector3().fromBufferAttribute(positions, index),
  );
  const keys = points.map(pointKey);
  const sums = new Map<string, Vector3>();
  for (const [index, key] of keys.entries()) {
    const sum = sums.get(key) ?? new Vector3();
    sum.add(new Vector3().fromBufferAttribute(normals, index));
    sums.set(key, sum);
  }
  const reach = width / mesh.scale.x;
  const pushed = points.map((point, index) => {
    const direction = sums.get(keys[index] ?? "") ?? new Vector3();
    return point
      .clone()
      .addScaledVector(direction.clone().normalize(), reach)
      .toArray();
  });
  const outline = new BufferGeometry();
  outline.setAttribute(
    "position",
    new Float32BufferAttribute(pushed.flat(), 3),
  );
  // A copy, since disposing a geometry deletes its index from the GPU, and the mesh still draws with its own.
  outline.setIndex(geometry.getIndex()?.clone() ?? null);
  return outline;
}
