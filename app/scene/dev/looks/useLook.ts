import { useEffect, useMemo } from "react";
import { useAtomValue } from "jotai";
import type { Material, Mesh } from "three";

import { lookAtom } from "@/scene/dev/lookAtom";
import type { Look } from "@/scene/dev/looks/look";
import { LOOKS, materialFor } from "@/scene/dev/looks/looks";

/** The look the scene is drawn in, or null for the pack's own. */
export function useLook(): Look | null {
  return LOOKS[useAtomValue(lookAtom)];
}

/** What the look draws a model's mesh with. */
export function useLookMaterial(mesh: Mesh): Material | Array<Material> {
  const look = useLook();
  const material = useMemo(() => materialFor(look, mesh), [look, mesh]);
  useEffect(
    () => () => {
      if (material !== mesh.material && !Array.isArray(material)) {
        material.dispose();
      }
    },
    [material, mesh],
  );
  return material;
}
