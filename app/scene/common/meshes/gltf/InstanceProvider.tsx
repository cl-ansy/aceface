import { useContext, useMemo, createContext } from "react";
import type { CompressedTexture } from "three";
import type { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { Merged } from "@react-three/drei";
import { a } from "@react-spring/three";
import type { MeshProps } from "@react-three/fiber";
import { useThree } from "@react-three/fiber";
import { suspend } from "suspend-react";

import { setAnisotropy } from "@/scene/common/loaders/anisotropy";
import { getKtx2Loader } from "@/scene/common/loaders/ktx2Loader";
import { CARD_NAMES, cardTexturePath } from "@/scene/common/meshes/cards";
import { createCardMeshes } from "@/scene/common/meshes/cardMeshes";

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
  const gl = useThree((state) => state.gl);
  const textures = suspend(
    () => loadCardTextures(getKtx2Loader(gl)),
    [CARD_TEXTURES_KEY],
  );
  const anisotropy = useThree((state) =>
    state.gl.capabilities.getMaxAnisotropy(),
  );
  const instances = useMemo(() => {
    const meshes = createCardMeshes(textures);
    for (const mesh of Object.values(meshes)) {
      setAnisotropy(mesh.material, anisotropy);
    }
    return meshes;
  }, [textures, anisotropy]);

  // three computes an InstancedMesh's bounding sphere once and never again, so
  // culling would test the cards against where they were before the deal:
  // nowhere, centred on the origin. Cards then vanish whenever the origin is
  // out of view, such as zoomed in on a seat.
  return (
    <Merged meshes={instances} frustumCulled={false} {...props}>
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
