import type { Mesh, Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { useLoader, useThree } from "@react-three/fiber";

import { getKtx2Loader } from "@/scene/common/loaders/ktx2Loader";
import { recordLoadedBytes } from "@/scene/common/loaders/loadingProgress";
import {
  CARD_MESH,
  CARD_SHADOW_MESH,
  CHIP_MESH,
  CHIP_SHADOW_MESH,
  FLOAT_CHIP_MESH,
  PEEKER_MESH,
  PEEKER_SHADOW_MESH,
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

function groupNode(nodes: Record<string, Object3D>, name: string): Object3D {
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
  /** Every value's chip, its base colour left to chips.ktx2. */
  chip: Mesh;
  /** The chip's rim alone, sharing its material. */
  floatChip: Mesh;
  /** The plane a resting chip's shadow is drawn on. */
  chipShadow: Mesh;
  /** The card's node, a group of its face, back and edge, for cardGeometry. */
  card: Object3D;
  /** The plane a resting card's shadow is drawn on. */
  cardShadow: Mesh;
  /** The peeker's node, and its housing and window under it. */
  peeker: { readonly node: Object3D; readonly meshes: ReadonlyArray<Mesh> };
  /** The plane the peeker's shadow is drawn on. */
  peekerShadow: Mesh;
} {
  const gl = useThree((state) => state.gl);
  const { nodes } = useLoader(
    GLTFLoader,
    TABLE_MODEL_PATH,
    (loader) => {
      loader.setKTX2Loader(getKtx2Loader(gl));
      loader.setMeshoptDecoder(MeshoptDecoder);
    },
    ({ loaded }) => {
      recordLoadedBytes(TABLE_MODEL_PATH, loaded);
    },
  );
  const table = TABLE_MESHES.map((name) => meshNode(nodes, name));
  const stool = meshNode(nodes, STOOL_MESH);
  const chip = meshNode(nodes, CHIP_MESH);
  const floatChip = meshNode(nodes, FLOAT_CHIP_MESH);
  const chipShadow = meshNode(nodes, CHIP_SHADOW_MESH);
  const card = groupNode(nodes, CARD_MESH);
  const cardShadow = meshNode(nodes, CARD_SHADOW_MESH);
  const peekerNode = groupNode(nodes, PEEKER_MESH);
  const peeker = {
    node: peekerNode,
    meshes: peekerNode.children.filter(isMesh),
  };
  const peekerShadow = meshNode(nodes, PEEKER_SHADOW_MESH);
  return {
    table,
    stool,
    chip,
    floatChip,
    chipShadow,
    card,
    cardShadow,
    peeker,
    peekerShadow,
  };
}
