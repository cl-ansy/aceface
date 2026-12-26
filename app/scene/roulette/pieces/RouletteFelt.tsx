import { useEffect, useLayoutEffect, useMemo } from "react";
import type { Mesh } from "three";
import { invalidate } from "@react-three/fiber";
import { useAtomValue } from "jotai";

import { pocketBox } from "@/lib/rouletteSpots";
import ModelMesh from "@/scene/common/meshes/ModelMesh";
import { createFeltLight } from "@/scene/roulette/pieces/feltLight";
import { litSpotAtom } from "@/state/rouletteBets";

/** The felt, with the numbers of the bet you're aiming at lit. */
export default function RouletteFelt({ mesh }: { readonly mesh: Mesh }) {
  const spot = useAtomValue(litSpotAtom);
  const felt = useMemo(() => {
    const { material, light } = createFeltLight(mesh);
    const lit = mesh.clone(false);
    lit.material = material;
    return { mesh: lit, material, light };
  }, [mesh]);
  useEffect(() => () => felt.material.dispose(), [felt]);
  useLayoutEffect(() => {
    felt.light(spot?.pockets.map(pocketBox) ?? []);
    invalidate();
  }, [felt, spot]);

  return <ModelMesh mesh={felt.mesh} />;
}
