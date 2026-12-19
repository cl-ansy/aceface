import { useLayoutEffect } from "react";
import type { Mesh, Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { useLoader, useThree } from "@react-three/fiber";

import { setAnisotropy } from "@/scene/common/loaders/anisotropy";
import { getKtx2Loader } from "@/scene/common/loaders/ktx2Loader";
import {
  STOOL_MESH,
  TABLE_MESH,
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
export function useTableModel(): { table: Mesh; stool: Mesh } {
  const gl = useThree((state) => state.gl);
  const { nodes } = useLoader(GLTFLoader, TABLE_MODEL_PATH, (loader) => {
    loader.setKTX2Loader(getKtx2Loader(gl));
    loader.setMeshoptDecoder(MeshoptDecoder);
  });
  const table = meshNode(nodes, TABLE_MESH);
  const stool = meshNode(nodes, STOOL_MESH);
  const anisotropy = gl.capabilities.getMaxAnisotropy();
  useLayoutEffect(() => {
    setAnisotropy(table.material, anisotropy);
    setAnisotropy(stool.material, anisotropy);
  }, [table, stool, anisotropy]);
  return { table, stool };
}
