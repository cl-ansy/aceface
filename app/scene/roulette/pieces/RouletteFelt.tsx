import { useEffect, useLayoutEffect, useMemo } from "react";
import type { Mesh } from "three";
import { invalidate, useThree } from "@react-three/fiber";
import { useAtomValue } from "jotai";

import { outsideBox, pocketBox, spotPoint } from "@/lib/rouletteSpots";
import ModelMesh from "@/scene/common/meshes/ModelMesh";
import { createFeltLight } from "@/scene/roulette/pieces/feltLight";
import { isKeyboardAimingAtom, litSpotAtom } from "@/state/rouletteBets";

const AIM_LINE_PX = 2;
const FOCUS_LINE_PX = 3;

/** The felt, with the numbers of the bet you're aiming at lit and a line round them, or round its own box off the numbers, and a ring where the chip will stand. Both lines are thicker for the keyboard, whose focus mark it is. */
export default function RouletteFelt({ mesh }: { readonly mesh: Mesh }) {
  const spot = useAtomValue(litSpotAtom);
  const isKeyboardAiming = useAtomValue(isKeyboardAimingAtom);
  const dpr = useThree(({ viewport }) => viewport.dpr);
  const felt = useMemo(() => {
    const { material, light } = createFeltLight(mesh);
    const lit = mesh.clone(false);
    lit.material = material;
    return { mesh: lit, material, light };
  }, [mesh]);
  useEffect(() => () => felt.material.dispose(), [felt]);
  useLayoutEffect(() => {
    const lit = spot?.pockets.map(pocketBox) ?? [];
    const own = spot && outsideBox(spot);
    felt.light({
      lit,
      outlined: own ? [own] : lit,
      ring: spot && spotPoint(spot.id),
      outlinePx: (isKeyboardAiming ? FOCUS_LINE_PX : AIM_LINE_PX) * dpr,
    });
    invalidate();
  }, [dpr, felt, isKeyboardAiming, spot]);

  return <ModelMesh mesh={felt.mesh} />;
}
