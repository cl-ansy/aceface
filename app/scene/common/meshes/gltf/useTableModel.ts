import type { Mesh, Object3D } from "three";

import {
  CARD_MESH,
  CARD_SHADOW_MESH,
  DISCARD_HOLDER_MESH,
  DISCARD_HOLDER_SHADOW_MESH,
  PEEKER_MESH,
  PEEKER_SHADOW_MESH,
  STOOL_MESH,
  TABLE_MESHES,
  TABLE_MODEL_PATH,
} from "@/scene/common/meshes/gltf/tableModel";
import {
  isMesh,
  meshNode,
  useModelNodes,
} from "@/scene/common/meshes/gltf/useModelNodes";

function groupNode(
  nodes: Readonly<Record<string, Object3D>>,
  name: string,
): Object3D {
  const node = nodes[name];
  if (node === undefined) {
    throw new Error(`${TABLE_MODEL_PATH} has no ${name} node`);
  }
  return node;
}

// Each mesh keeps its node's position, quaternion and scale, which hold
// meshopt's dequantization, so render it with them.
export function useTableModel(): {
  /** The table's material zones, in TABLE_MESHES order. */
  table: ReadonlyArray<Mesh>;
  stool: Mesh;
  /** The card's node, a group of its face, back and edge, for cardGeometry. */
  card: Object3D;
  /** The plane a resting card's shadow is drawn on. */
  cardShadow: Mesh;
  /** The peeker's node, and its housing, window and slot floor under it. */
  peeker: { readonly node: Object3D; readonly meshes: ReadonlyArray<Mesh> };
  /** The plane the peeker's shadow is drawn on. */
  peekerShadow: Mesh;
  /** The discard holder's node, and its base, clear walls and their edges under it. */
  discardHolder: {
    readonly node: Object3D;
    readonly meshes: ReadonlyArray<Mesh>;
  };
  /** The plane the discard holder's shadow is drawn on. */
  discardHolderShadow: Mesh;
} {
  const nodes = useModelNodes(TABLE_MODEL_PATH);
  const table = TABLE_MESHES.map((name) =>
    meshNode(TABLE_MODEL_PATH, nodes, name),
  );
  const stool = meshNode(TABLE_MODEL_PATH, nodes, STOOL_MESH);
  const card = groupNode(nodes, CARD_MESH);
  const cardShadow = meshNode(TABLE_MODEL_PATH, nodes, CARD_SHADOW_MESH);
  const peekerNode = groupNode(nodes, PEEKER_MESH);
  const peeker = {
    node: peekerNode,
    meshes: peekerNode.children.filter(isMesh),
  };
  const peekerShadow = meshNode(TABLE_MODEL_PATH, nodes, PEEKER_SHADOW_MESH);
  const discardHolderNode = groupNode(nodes, DISCARD_HOLDER_MESH);
  const discardHolder = {
    node: discardHolderNode,
    meshes: discardHolderNode.children.filter(isMesh),
  };
  const discardHolderShadow = meshNode(
    TABLE_MODEL_PATH,
    nodes,
    DISCARD_HOLDER_SHADOW_MESH,
  );
  return {
    table,
    stool,
    card,
    cardShadow,
    peeker,
    peekerShadow,
    discardHolder,
    discardHolderShadow,
  };
}
