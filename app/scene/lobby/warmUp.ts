import type {
  Camera,
  CompressedTexture,
  Group,
  Object3D,
  Scene,
  WebGLRenderer,
} from "three";

import { isMesh } from "@/scene/common/meshes/gltf/useModelNodes";
import { gpuDone, nextRender } from "@/scene/lobby/frames";

function isCompressedTexture(value: unknown): value is CompressedTexture {
  return (
    typeof value === "object" &&
    value !== null &&
    "isCompressedTexture" in value &&
    value.isCompressedTexture === true
  );
}

/** The maps its meshes draw, with those only a patched shader samples. */
export function objectTextures(root: Object3D): ReadonlySet<CompressedTexture> {
  const textures = new Set<CompressedTexture>();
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
export async function warmUp(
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
