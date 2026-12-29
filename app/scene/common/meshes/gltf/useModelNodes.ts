import { useEffect } from "react";
import type { Material, Mesh, Object3D, Texture } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { useLoader, useThree } from "@react-three/fiber";

import { getKtx2Loader } from "@/scene/common/loaders/ktx2Loader";
import type { AssetPath } from "@/scene/common/loaders/loadingProgress";
import { recordLoadedBytes } from "@/scene/common/loaders/loadingProgress";

export type ModelNodes = Readonly<Record<string, Object3D>>;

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

function isTexture(value: unknown): value is Texture {
  return typeof value === "object" && value !== null && "isTexture" in value;
}

function disposeMaterial(material: Material): void {
  for (const value of Object.values(material)) {
    if (isTexture(value)) {
      value.dispose();
    }
  }
  material.dispose();
}

function disposeMesh({ geometry, material }: Mesh): void {
  geometry.dispose();
  for (const each of Array.isArray(material) ? material : [material]) {
    disposeMaterial(each);
  }
}

/** How many are drawing from each model that's loaded. */
const users = new WeakMap<ModelNodes, number>();

function addUsers(nodes: ModelNodes, change: number): number {
  const count = (users.get(nodes) ?? 0) + change;
  users.set(nodes, count);
  return count;
}

/**
 * Loads a model and gives its nodes by name. The last to stop drawing from it
 * frees the GPU's copy, since the lobby and a table outside it share the room.
 * The download stays, and three uploads it again when it's next drawn.
 */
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
  useEffect(() => {
    addUsers(nodes, 1);
    return () => {
      if (addUsers(nodes, -1) > 0) {
        return;
      }
      for (const node of Object.values(nodes)) {
        if (isMesh(node)) {
          disposeMesh(node);
        }
      }
    };
  }, [nodes]);
  return nodes;
}
