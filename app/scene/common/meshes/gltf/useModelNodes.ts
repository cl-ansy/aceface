import type { Mesh, Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { useLoader, useThree } from "@react-three/fiber";

import { getKtx2Loader } from "@/scene/common/loaders/ktx2Loader";
import type { AssetPath } from "@/scene/common/loaders/loadingProgress";
import { recordLoadedBytes } from "@/scene/common/loaders/loadingProgress";

type ModelNodes = Readonly<Record<string, Object3D>>;

export function isMesh(node: Object3D | undefined): node is Mesh {
  return node !== undefined && "isMesh" in node && node.isMesh === true;
}

export function meshNode(
  path: AssetPath,
  nodes: ModelNodes,
  name: string,
): Mesh {
  const node = nodes[name];
  if (!isMesh(node)) {
    throw new Error(`${path} has no mesh named ${name}`);
  }
  return node;
}

/** Loads a model and gives its nodes by name. */
export function useModelNodes(path: AssetPath): ModelNodes {
  const gl = useThree((state) => state.gl);
  const { nodes } = useLoader(
    GLTFLoader,
    path,
    (loader) => {
      loader.setKTX2Loader(getKtx2Loader(gl));
      loader.setMeshoptDecoder(MeshoptDecoder);
    },
    ({ loaded }) => {
      recordLoadedBytes(path, loaded);
    },
  );
  return nodes;
}
