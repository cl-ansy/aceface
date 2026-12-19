import { useContext, useMemo, createContext } from "react";
import type { CompressedTexture, Mesh, Object3D } from "three";
import type { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { useGLTF, Merged } from "@react-three/drei";
import { a } from "@react-spring/three";
import type { MeshProps } from "@react-three/fiber";
import { useThree } from "@react-three/fiber";
import { suspend } from "suspend-react";

import { getKtx2Loader } from "@/scene/common/loaders/ktx2Loader";
import { CARD_NAMES, cardTexturePath } from "@/scene/common/meshes/cards";
import { createCardMeshes } from "@/scene/common/meshes/cardMeshes";

const MODEL_PATH = "/assets/models/Blackjack.glb";
const CARD_TEXTURES_KEY = "card-textures";

async function loadCardTextures(
  loader: KTX2Loader,
): Promise<Record<string, CompressedTexture>> {
  // A load reports its start to three's DefaultLoadingManager, and
  // LoadingProgress sets state when it hears one. Starting on a microtask
  // keeps that setState out of this component's render.
  await Promise.resolve();
  return Object.fromEntries(
    await Promise.all(
      CARD_NAMES.map(
        async (name) =>
          [name, await loader.loadAsync(cardTexturePath(name))] as const,
      ),
    ),
  );
}

function isMesh(node: Object3D | undefined): node is Mesh {
  return node !== undefined && "isMesh" in node && node.isMesh === true;
}

function meshNode(nodes: Record<string, Object3D>, name: string): Mesh {
  const node = nodes[name];
  if (!isMesh(node)) {
    throw new Error(`${MODEL_PATH} has no mesh named ${name}`);
  }
  return node;
}

type ContextType = Record<
  string,
  React.ForwardRefExoticComponent<JSX.IntrinsicElements["mesh"]>
>;

export const InstanceContext = createContext<ContextType>({});

export function InstanceProvider({
  children,
  ...props
}: {
  children: React.ReactNode;
}) {
  const { nodes } = useGLTF(MODEL_PATH);
  const gl = useThree((state) => state.gl);
  const textures = suspend(
    () => loadCardTextures(getKtx2Loader(gl)),
    [CARD_TEXTURES_KEY],
  );
  const instances = useMemo(
    () => ({
      BlackjackTable: meshNode(nodes, "BlackjackTable"),
      ...createCardMeshes(textures),
    }),
    [nodes, textures],
  );

  return (
    <Merged meshes={instances} {...props}>
      {(instances: ContextType) => (
        <InstanceContext.Provider value={instances}>
          {children}
        </InstanceContext.Provider>
      )}
    </Merged>
  );
}

export function MeshInstance({
  name,
  meshProps,
  ...props
}: {
  name: string;
  meshProps?: MeshProps;
} & JSX.IntrinsicElements["group"]) {
  const instances = useContext(InstanceContext);

  const Instance = instances[name];
  if (!Instance) {
    return null;
  }

  return (
    <a.group {...props} dispose={null}>
      <Instance {...meshProps} />
    </a.group>
  );
}

useGLTF.preload(MODEL_PATH);
