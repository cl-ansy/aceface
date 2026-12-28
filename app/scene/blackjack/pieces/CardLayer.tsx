import { useEffect, useImperativeHandle, useMemo } from "react";
import type { Ref } from "react";
import { useThree } from "@react-three/fiber";
import { suspend } from "suspend-react";

import { loadArrayTexture } from "@/scene/common/loaders/arrayTexture";
import { CARD_TEXTURE_KEY } from "@/scene/common/loaders/assetCaches";
import { getKtx2Loader } from "@/scene/common/loaders/ktx2Loader";
import { cardGeometry } from "@/scene/common/meshes/cardGeometry";
import type { CardInstances } from "@/scene/common/meshes/cardLayer";
import {
  createCardInstances,
  disposeCardInstances,
} from "@/scene/common/meshes/cardLayer";
import { CARD_TEXTURE_PATH } from "@/scene/common/meshes/cards";
import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";

/** Every card on the table and its shadow, drawn as two instanced meshes. It renders once; TablePlayer moves the cards. */
export default function CardLayer({ ref }: { ref: Ref<CardInstances> }) {
  const gl = useThree((state) => state.gl);
  const texture = suspend(
    () => loadArrayTexture(getKtx2Loader(gl), CARD_TEXTURE_PATH),
    [CARD_TEXTURE_KEY],
  );
  const { card, cardShadow } = useTableModel();
  const instances = useMemo(
    () => createCardInstances(texture, cardGeometry(card), cardShadow),
    [texture, card, cardShadow],
  );
  useImperativeHandle(ref, () => instances, [instances]);
  useEffect(
    () => () => {
      disposeCardInstances(instances);
    },
    [instances],
  );
  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <>
      <primitive object={instances.mesh} dispose={null} />
      <primitive object={instances.shadows.mesh} dispose={null} />
    </>
  );
}
