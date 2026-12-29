import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import type {
  Camera,
  Group,
  Object3D,
  Scene,
  Texture,
  WebGLRenderer,
} from "three";
import { useThree } from "@react-three/fiber";
import { useAtomValue, useSetAtom } from "jotai";

import LoadingProgress from "@/scene/common/loaders/LoadingProgress";
import { isMesh } from "@/scene/common/meshes/gltf/useModelNodes";
import { gpuDone, nextRender } from "@/scene/lobby/frames";
import {
  isLandedAtom,
  isTableShownAtom,
  warmTableAtom,
} from "@/state/lobbyScene";

function isCompressedTexture(value: unknown): value is Texture {
  return (
    typeof value === "object" &&
    value !== null &&
    "isCompressedTexture" in value &&
    value.isCompressedTexture === true
  );
}

/** The maps its meshes draw, with those only a patched shader samples. */
function objectTextures(root: Object3D): ReadonlySet<Texture> {
  const textures = new Set<Texture>();
  root.traverse((object) => {
    if (!isMesh(object)) {
      return;
    }
    for (const material of [object.material].flat()) {
      const drawn: ReadonlyArray<unknown> = Object.values(material);
      const listed: ReadonlyArray<unknown> = Object.values(material.userData);
      for (const texture of [...drawn, ...listed].filter(isCompressedTexture)) {
        textures.add(texture);
      }
    }
  });
  return textures;
}

/** Uploads its maps a frame apart and compiles its shaders, all before it's drawn. */
async function warmUp(
  { gl, scene }: { readonly gl: WebGLRenderer; readonly scene: Scene },
  camera: Camera,
  group: Group,
  hasLeft: () => boolean,
): Promise<void> {
  for (const texture of objectTextures(group)) {
    if (hasLeft()) {
      return;
    }
    gl.initTexture(texture);
    await nextRender();
  }
  if (hasLeft()) {
    return;
  }
  await gl.compileAsync(group, camera, scene);
  await gpuDone(gl);
}

/**
 * Hides a table until the camera has landed and it can be drawn without a
 * stall, when it takes the low table's place in one frame. The loading band
 * shows if the camera gets there first.
 */
export function WarmedUp({
  table,
  children,
}: {
  readonly table: string;
  readonly children: ReactNode;
}) {
  const group = useRef<Group>(null);
  const isShown = useAtomValue(isTableShownAtom);
  const isLanded = useAtomValue(isLandedAtom);
  const setWarmTable = useSetAtom(warmTableAtom);
  const get = useThree((state) => state.get);

  useEffect(() => {
    const mounted = group.current;
    if (mounted === null) {
      return;
    }
    const { gl, scene, camera } = get();
    let left = false;
    const hasLeft = () => left;
    void warmUp({ gl, scene }, camera, mounted, hasLeft)
      .catch((error: unknown) => {
        // oxlint-disable-next-line no-console -- it shows all the same, with a stall
        console.error("The table didn't warm up", error);
      })
      .then(() => {
        if (!hasLeft()) {
          setWarmTable(table);
        }
      });
    return () => {
      left = true;
      setWarmTable(null);
    };
  }, [get, setWarmTable, table]);

  return (
    <>
      <group ref={group} visible={isShown}>
        {children}
      </group>
      {isLanded && !isShown && <LoadingProgress />}
    </>
  );
}
