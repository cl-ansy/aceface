import type { Mesh, Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { useLoader, useThree } from "@react-three/fiber";

import { getKtx2Loader } from "@/scene/common/loaders/ktx2Loader";
import { TABLE_CHOICE } from "@/lib/table";
import {
  CARD_MESH,
  CHIP_MESH,
  FLOAT_CHIP_MESH,
  STOOL_MESH,
  TABLE_MESHES,
  TABLE_MODEL_PATH,
} from "@/scene/common/meshes/gltf/tableModel";

function isMesh(node: Object3D | undefined): node is Mesh {
  return node !== undefined && "isMesh" in node && node.isMesh === true;
}

function meshNode(nodes: Record<string, Object3D>, name: string): Mesh {
  const node = nodes[name];
  if (!isMesh(node)) {
    throw new Error(`${TABLE_MODEL_PATH} has no mesh named ${name}`);
  }
  return node;
}

// Each mesh keeps its node's position, quaternion and scale, which hold
// meshopt's dequantization, so render it with them.
export function useTableModel(): {
  /** The chosen table's meshes. */
  table: ReadonlyArray<Mesh>;
  stool: Mesh;
  /** Every value's chip, its base colour left to chips.ktx2. */
  chip: Mesh;
  /** The chip's rim alone, sharing its material. */
  floatChip: Mesh;
  /** The card's node, a group of its face, back and edge, for cardGeometry. */
  card: Object3D;
} {
  const gl = useThree((state) => state.gl);
  const { nodes } = useLoader(GLTFLoader, TABLE_MODEL_PATH, (loader) => {
    loader.setKTX2Loader(getKtx2Loader(gl));
    loader.setMeshoptDecoder(MeshoptDecoder);
  });
  const table = TABLE_MESHES[TABLE_CHOICE].map((name) => meshNode(nodes, name));
  const stool = meshNode(nodes, STOOL_MESH);
  const chip = meshNode(nodes, CHIP_MESH);
  const floatChip = meshNode(nodes, FLOAT_CHIP_MESH);
  const card = nodes[CARD_MESH];
  if (card === undefined) {
    throw new Error(`${TABLE_MODEL_PATH} has no ${CARD_MESH} node`);
  }
  return { table, stool, chip, floatChip, card };
}
