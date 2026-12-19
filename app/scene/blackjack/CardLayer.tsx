import { useEffect, useImperativeHandle, useMemo } from "react";
import type { Ref } from "react";
import type { CompressedArrayTexture, CompressedTexture } from "three";
import type { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { useThree } from "@react-three/fiber";
import { suspend } from "suspend-react";

import { CARD_TEXTURE_KEY } from "@/scene/common/loaders/assetCaches";
import { getKtx2Loader } from "@/scene/common/loaders/ktx2Loader";
import type { CardInstances } from "@/scene/common/meshes/cardLayer";
import {
  createCardInstances,
  disposeCardInstances,
} from "@/scene/common/meshes/cardLayer";
import { CARD_TEXTURE_PATH } from "@/scene/common/meshes/cards";

function isArrayTexture(
  texture: CompressedTexture,
): texture is CompressedArrayTexture {
  return "isCompressedArrayTexture" in texture;
}

async function loadCardTexture(
  loader: KTX2Loader,
): Promise<CompressedArrayTexture> {
  // A load reports its start to three's DefaultLoadingManager, and
  // LoadingProgress sets state when it hears one. Starting on a microtask
  // keeps that setState out of this component's render.
  await Promise.resolve();
  const texture = await loader.loadAsync(CARD_TEXTURE_PATH);
  if (!isArrayTexture(texture)) {
    throw new TypeError(`${CARD_TEXTURE_PATH} has one layer, not one per card`);
  }
  return texture;
}

/** Every card on the table, drawn as one instanced mesh. It renders once; TablePlayer moves the cards. */
export default function CardLayer({ ref }: { ref: Ref<CardInstances> }) {
  const gl = useThree((state) => state.gl);
  const texture = suspend(
    () => loadCardTexture(getKtx2Loader(gl)),
    [CARD_TEXTURE_KEY],
  );
  const instances = useMemo(() => createCardInstances(texture), [texture]);
  useImperativeHandle(ref, () => instances, [instances]);
  useEffect(
    () => () => {
      disposeCardInstances(instances);
    },
    [instances],
  );

  return <primitive object={instances.mesh} dispose={null} />;
}
