import type {
  BufferAttribute,
  InterleavedBufferAttribute,
  Mesh,
  Object3D,
} from "three";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { CARD_THICKNESS } from "@/scene/common/meshes/cards";

/** The card model's primitives: its face, back and edge. */
export const CARD_SIDES = 3;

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

/**
 * The card model's face, back and edge merged into one geometry, in that
 * order as its groups 0 to 2, with the model node's transform applied, since
 * it holds meshopt's dequantization. Lying face up, its top away from the player.
 */
export function cardGeometry(card: Object3D): BufferGeometry {
  const sides = card.children.filter(isMesh).map((mesh) => {
    const side = new BufferGeometry();
    for (const [name, attribute] of Object.entries(mesh.geometry.attributes)) {
      side.setAttribute(name, asFloats(attribute));
    }
    const index = mesh.geometry.getIndex();
    if (index !== null) {
      side.setIndex(index.clone());
    }
    mesh.updateMatrix();
    return side.applyMatrix4(mesh.matrix);
  });
  if (sides.length !== CARD_SIDES) {
    throw new Error(
      `The card model has ${sides.length} sides, not its face, back and edge`,
    );
  }
  const merged = mergeGeometries(sides, true);
  if (merged === null) {
    throw new Error("The card model's sides don't merge");
  }
  card.updateMatrix();
  return merged.applyMatrix4(card.matrix);
}

/** The card's geometry made `thickness` thick, for the shoe's block and the cut card. */
export function cardGeometryAt(
  card: BufferGeometry,
  thickness: number,
): BufferGeometry {
  return card.clone().scale(1, thickness / CARD_THICKNESS, 1);
}
