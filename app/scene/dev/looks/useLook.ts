import { useEffect, useMemo } from "react";
import { useAtomValue } from "jotai";
import type { Material } from "three";
import { BackSide, Mesh, MeshBasicMaterial } from "three";

import { lookAtom } from "@/scene/dev/lookAtom";
import type { Look } from "@/scene/dev/looks/look";
import { LOOKS, materialFor } from "@/scene/dev/looks/looks";
import { outlineGeometry } from "@/scene/dev/looks/outlineGeometry";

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

/** The look's outline of a model's mesh, for OutlineMesh, or null where the look has none. */
export function useLookOutline(mesh: Mesh): Mesh | null {
  const outline = useLook()?.outline;
  const drawn = useMemo(() => {
    if (outline === undefined) {
      return null;
    }
    const hull = new Mesh(
      outlineGeometry(mesh, outline.width),
      new MeshBasicMaterial({
        color: outline.color,
        side: BackSide,
        toneMapped: false,
      }),
    );
    hull.position.copy(mesh.position);
    hull.quaternion.copy(mesh.quaternion);
    hull.scale.copy(mesh.scale);
    return hull;
  }, [mesh, outline]);
  useEffect(
    () => () => {
      drawn?.geometry.dispose();
      drawn?.material.dispose();
    },
    [drawn],
  );
  return drawn;
}
