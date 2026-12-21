import type {
  BufferAttribute,
  InterleavedBufferAttribute,
  Mesh,
  Object3D,
} from "three";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** The card model's primitives: its face, back and edge. */
export const CARD_SIDES = 3;

const merged = new WeakMap<Object3D, BufferGeometry>();

function isMesh(node: Object3D): node is Mesh {
  return "isMesh" in node && node.isMesh === true;
}

/** An attribute as plain floats, which a transform can take past its quantized range. */
function asFloats(
  attribute: BufferAttribute | InterleavedBufferAttribute,
): Float32BufferAttribute {
  const readers = [
    (index: number) => attribute.getX(index),
    (index: number) => attribute.getY(index),
    (index: number) => attribute.getZ(index),
    (index: number) => attribute.getW(index),
  ].slice(0, attribute.itemSize);
  const values = new Float32Array(attribute.count * attribute.itemSize);
  for (let index = 0; index < attribute.count; index++) {
    readers.forEach((read, component) => {
      values[index * attribute.itemSize + component] = read(index);
    });
  }
  return new Float32BufferAttribute(values, attribute.itemSize);
}

function mergedSides(sides: Array<BufferGeometry>): BufferGeometry {
  const geometry = mergeGeometries(sides, true);
  if (geometry === null) {
    throw new Error("The card model's sides don't merge");
  }
  return geometry;
}

/**
 * A side as it lies, and bowed by its morph target, which GLTFLoader gives
 * as each point's move.
 */
function sideShapes(mesh: Mesh): {
  readonly flat: BufferGeometry;
  readonly bowed: BufferGeometry;
} {
  if (mesh.geometry.morphAttributes.position === undefined) {
    throw new Error("The card model has no bow as its morph target");
  }
  const flat = new BufferGeometry();
  for (const [name, attribute] of Object.entries(mesh.geometry.attributes)) {
    flat.setAttribute(name, asFloats(attribute));
  }
  const index = mesh.geometry.getIndex();
  if (index !== null) {
    flat.setIndex(index.clone());
  }
  const bowed = flat.clone();
  for (const [name, [moves]] of Object.entries(mesh.geometry.morphAttributes)) {
    const attribute = bowed.getAttribute(name);
    if (moves === undefined || attribute === undefined) {
      continue;
    }
    const moved = asFloats(moves);
    for (let point = 0; point < attribute.count; point++) {
      for (let axis = 0; axis < attribute.itemSize; axis++) {
        attribute.setComponent(
          point,
          axis,
          attribute.getComponent(point, axis) + moved.getComponent(point, axis),
        );
      }
    }
  }
  mesh.updateMatrix();
  return {
    flat: flat.applyMatrix4(mesh.matrix),
    bowed: bowed.applyMatrix4(mesh.matrix),
  };
}

/**
 * The card model's face, back and edge merged into one geometry, in that
 * order as its groups 0 to 2, with the model node's transform applied, since
 * it holds meshopt's dequantization. Lying face up and flat, its top away
 * from the player, with the bowed card's positions and normals as its one
 * morph target, whole rather than as moves, so an influence of 1 is the bow.
 * It's merged once per model and shared, so a mesh drawn from it takes a copy.
 */
export function cardGeometry(card: Object3D): BufferGeometry {
  const known = merged.get(card);
  if (known !== undefined) {
    return known;
  }
  const sides = card.children.filter(isMesh).map(sideShapes);
  if (sides.length !== CARD_SIDES) {
    throw new Error(
      `The card model has ${sides.length} sides, not its face, back and edge`,
    );
  }
  card.updateMatrix();
  const geometry = mergedSides(sides.map(({ flat }) => flat)).applyMatrix4(
    card.matrix,
  );
  const bowed = mergedSides(sides.map(({ bowed }) => bowed)).applyMatrix4(
    card.matrix,
  );
  geometry.morphAttributes = {
    position: [bowed.getAttribute("position")],
    normal: [bowed.getAttribute("normal")],
  };
  geometry.morphTargetsRelative = false;
  merged.set(card, geometry);
  return geometry;
}

/** The flat card's geometry made `thickness` thick, for the shoe's block and the cut card. */
export function cardGeometryAt(
  card: BufferGeometry,
  thickness: number,
): BufferGeometry {
  const geometry = card.clone();
  geometry.morphAttributes = {};
  geometry.computeBoundingBox();
  const modelThickness =
    (geometry.boundingBox?.max.y ?? 0) - (geometry.boundingBox?.min.y ?? 0);
  return geometry.scale(1, thickness / modelThickness, 1);
}
